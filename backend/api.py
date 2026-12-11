import re
from pathlib import Path
from functools import lru_cache

import numpy as np
import pandas as pd
import joblib
import yfinance as yf

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from forecast_service import get_forecast_page

# =========================================
# CONFIGURATION
# =========================================

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODEL_DIR = BASE_DIR / "models"

GOLD_FILE = DATA_DIR / "gold_features_initial.csv"
# Berita yang sudah dinilai FinBERT (bukan arsip mentah news_sentiment_raw.csv)
NEWS_FILE = DATA_DIR / "processed" / "news_finbert_results.csv"
NEWS_META_FILE = DATA_DIR / "processed" / "news_for_finbert.csv"  # hanya untuk kolom url
PANEL_FILE = DATA_DIR / "sentiment_market_panel.csv"

RETURN_MODEL = MODEL_DIR / "xgboost_return.joblib"
RETURN_RESULTS = MODEL_DIR / "return_predictions.csv"

# Aturan keputusan (laporan Subbab 2.2.6 / 3.7, Tabel 3.6)
SIGNAL_THRESHOLD_PCT = 2.0      # ambang BUY / SELL
SENTIMENT_WINDOW_DAYS = 30      # jendela penyaring sentimen
SENTIMENT_HOLD_RATIO = 0.5      # proporsi berita berlawanan arah yang menahan sinyal

# True  = hanya berita Fed/FOMC, CPI, NFP (ruang lingkup laporan Subbab 3.3.2)
# False = semua berita yang lolos seleksi FinBERT; yang di luar 3 topik diberi kategori terpisah
REPORT_CATEGORIES_ONLY = True

app = FastAPI(
    title="GoldVision API",
    version="2.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================
# DATA LOADER
# =========================================

@lru_cache(maxsize=1)
def load_gold():

    if not GOLD_FILE.exists():
        raise FileNotFoundError("Gold CSV tidak ditemukan.")

    df = pd.read_csv(GOLD_FILE)

    required = [
        "Date", "Open", "High", "Low", "Close", "Volume",
        "return_1d", "return_5d", "return_21d",
        "ma_5", "ma_21", "volatility_21d",
        "news_count_cpi", "news_count_fed",
        "news_count_jobs", "target_next_close"
    ]

    missing = [c for c in required if c not in df.columns]

    if missing:
        raise ValueError(f"Kolom dataset tidak lengkap: {missing}")

    df["Date"] = pd.to_datetime(df["Date"], errors="coerce")

    for col in required[1:]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = (
        df.dropna(subset=["Date", "Close"])
        .sort_values("Date")
        .reset_index(drop=True)
    )

    return df


# =========================================
# NEWS (FinBERT, ruang lingkup: Fed/FOMC, CPI, NFP)
# =========================================

# Urutan = prioritas kategori utama (yang paling spesifik lebih dulu).
# Ini heuristik kata kunci pada judul; perlu dicek manual sebelum dilaporkan.
CATEGORY_RULES = [
    ("NFP / Tenaga kerja", re.compile(
        r"\bnfp\b|non-?farm|payrolls?|jobs report|employment report|"
        r"labou?r market|job (?:growth|gains|openings)", re.I)),
    ("CPI / Inflasi", re.compile(
        r"\bcpi\b|inflation|consumer price", re.I)),
    ("Fed / FOMC", re.compile(
        r"\bfed\b|federal reserve|fomc|powell|warsh|dot plot|"
        r"rate (?:cut|hike|decision)s?|interest rates?", re.I)),
]

OUT_OF_SCOPE = "Di luar 3 indikator"


def classify_categories(title):
    return [name for name, pattern in CATEGORY_RULES if pattern.search(title)]


def normalize_sentiment(value):
    value = str(value).lower().strip()

    if "pos" in value:
        return "positive"
    if "neg" in value:
        return "negative"

    return "neutral"


@lru_cache(maxsize=1)
def load_news():

    if not NEWS_FILE.exists():
        raise FileNotFoundError("News FinBERT CSV tidak ditemukan.")

    df = pd.read_csv(NEWS_FILE)

    required = ["date", "title", "finbert_label"]

    missing = [c for c in required if c not in df.columns]

    if missing:
        raise ValueError(f"Kolom berita tidak ditemukan: {missing}")

    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["title"] = df["title"].fillna("").astype(str)
    df["sentiment"] = df["finbert_label"].apply(normalize_sentiment)

    if "finbert_confidence" in df.columns:
        df["confidence"] = pd.to_numeric(
            df["finbert_confidence"], errors="coerce"
        )
    else:
        df["confidence"] = np.nan

    # URL ada di news_for_finbert.csv; baris dan judulnya berurutan sama.
    df["url"] = ""

    if NEWS_META_FILE.exists():
        meta = pd.read_csv(NEWS_META_FILE, usecols=["title", "url"])

        same_order = (
            len(meta) == len(df)
            and (meta["title"].fillna("").astype(str).values
                 == df["title"].values).all()
        )

        if same_order:
            df["url"] = meta["url"].fillna("").astype(str).values

    df["categories"] = df["title"].apply(
        lambda t: classify_categories(t) or [OUT_OF_SCOPE]
    )

    if REPORT_CATEGORIES_ONLY:
        df = df[df["categories"].apply(lambda c: c != [OUT_OF_SCOPE])]

    df["category"] = df["categories"].apply(lambda c: c[0])

    return (
        df.dropna(subset=["date"])
        .sort_values("date", ascending=False)
        .reset_index(drop=True)
    )


@lru_cache(maxsize=1)
def news_scope_info():

    raw_total = int(len(pd.read_csv(NEWS_FILE, usecols=["title"])))
    kept = int(len(load_news()))

    return {
        "raw_total": raw_total,
        "kept": kept,
        "excluded_out_of_scope": raw_total - kept,
        "report_categories_only": REPORT_CATEGORIES_ONLY,
    }


def news_item(index, row):

    return {
        "id": int(index),
        "date": row["date"].strftime("%Y-%m-%d"),
        "title": row["title"],
        "source": str(row.get("source", "")),
        "url": str(row.get("url", "")),
        "category": row["category"],
        "categories": list(row["categories"]),
        "sentiment": row["sentiment"],
        "confidence": (
            None if pd.isna(row["confidence"])
            else round(float(row["confidence"]), 4)
        ),
    }


# =========================================
# GOLD HISTORY
# =========================================

def gold_payload(days=None):

    df = load_gold().copy()

    total = len(df)

    if days is not None:

        cutoff = df["Date"].max() - pd.Timedelta(days=days)
        df = df[df["Date"] >= cutoff]

    records = []

    for _, row in df.iterrows():

        records.append({
            "date": row["Date"].strftime("%Y-%m-%d"),
            "price": float(row["Close"]),
            "Open": float(row["Open"]),
            "High": float(row["High"]),
            "Low": float(row["Low"]),
            "Close": float(row["Close"]),
            "Volume": float(row["Volume"]),
            "return_1d": float(row["return_1d"]),
            "return_5d": float(row["return_5d"]),
            "return_21d": float(row["return_21d"]),
            "ma_5": float(row["ma_5"]),
            "ma_21": float(row["ma_21"]),
            "volatility_21d": float(row["volatility_21d"]),
            "news_count_cpi": int(row["news_count_cpi"]),
            "news_count_fed": int(row["news_count_fed"]),
            "news_count_jobs": int(row["news_count_jobs"]),
        })

    latest = df.iloc[-1]

    return {
        "source": GOLD_FILE.name,
        "total_records": total,
        "returned_records": len(records),
        "latest_date": latest["Date"].strftime("%Y-%m-%d"),
        "latest_close": float(latest["Close"]),
        "history": records
    }


# =========================================
# SENTIMENT
# =========================================

def sentiment_payload():

    df = load_news()

    counts = df["sentiment"].value_counts()

    positive = int(counts.get("positive", 0))
    neutral = int(counts.get("neutral", 0))
    negative = int(counts.get("negative", 0))

    total = positive + neutral + negative

    def percentage(value):
        return round(value / total * 100, 2) if total else 0

    daily = df.copy()
    daily["day"] = daily["date"].dt.strftime("%Y-%m-%d")

    grouped = (
        daily.groupby(["day", "sentiment"])
        .size()
        .unstack(fill_value=0)
        .sort_index()
    )

    trend = []

    for day, row in grouped.iterrows():

        trend.append({
            "date": day,
            "positive": int(row.get("positive", 0)),
            "neutral": int(row.get("neutral", 0)),
            "negative": int(row.get("negative", 0))
        })

    by_category = {
        name: int(df["categories"].apply(lambda c, n=name: n in c).sum())
        for name, _ in CATEGORY_RULES
    }

    latest = [
        news_item(i, row) for i, (_, row) in enumerate(df.head(100).iterrows())
    ]

    return {
        "source": NEWS_FILE.name,
        "model": "ProsusAI/finbert",
        "total_records": total,
        "period_start": df["date"].min().strftime("%Y-%m-%d"),
        "period_end": df["date"].max().strftime("%Y-%m-%d"),
        "scope": news_scope_info(),
        "by_category": by_category,
        "counts": {
            "positive": positive,
            "neutral": neutral,
            "negative": negative
        },
        "percent": {
            "positive": percentage(positive),
            "neutral": percentage(neutral),
            "negative": percentage(negative)
        },
        "trend": trend,
        "latest_news": latest
    }


# =========================================
# XGBOOST
# =========================================

@lru_cache(maxsize=1)
def load_return_model():

    if not RETURN_MODEL.exists():
        raise FileNotFoundError("Model XGBoost tidak ditemukan.")

    return joblib.load(RETURN_MODEL)


def predict_next_day():

    bundle = load_return_model()

    model = bundle["model"]
    features = bundle["features"]

    df = load_gold()
    latest = df.iloc[-1]

    missing = [
        feature for feature in features
        if feature not in df.columns
    ]

    if missing:
        raise ValueError(f"Fitur model tidak ditemukan: {missing}")

    X = pd.DataFrame([
        {feature: float(latest[feature]) for feature in features}
    ])

    predicted_return = float(model.predict(X)[0])

    close = float(latest["Close"])

    return {
        "model": "xgboost_return.joblib",
        "horizon_trading_days": 1,
        "as_of_date": latest["Date"].strftime("%Y-%m-%d"),
        "base_close": close,
        "predicted_return_pct": predicted_return * 100,
        "predicted_price": close * (1 + predicted_return),
        "note": "Prediksi satu langkah berikutnya, bukan prediksi 21 hari."
    }


# =========================================
# DECISION RULE (BUY / HOLD / SELL)
# =========================================

def sentiment_window_stats(as_of):

    df = load_news()

    start = as_of - pd.Timedelta(days=SENTIMENT_WINDOW_DAYS)
    window = df[(df["date"] > start) & (df["date"] <= as_of)]

    n = int(len(window))
    pos = int((window["sentiment"] == "positive").sum())
    neg = int((window["sentiment"] == "negative").sum())
    neu = n - pos - neg

    return {
        "as_of_date": as_of.strftime("%Y-%m-%d"),
        "window_days": SENTIMENT_WINDOW_DAYS,
        "n": n,
        "positive": pos,
        "neutral": neu,
        "negative": neg,
        "positive_ratio": (pos / n) if n else None,
        "negative_ratio": (neg / n) if n else None,
    }


def decision_signal(predicted_return_pct, as_of, horizon_days=1):

    base = {
        "signal": None,
        "threshold_pct": SIGNAL_THRESHOLD_PCT,
        "horizon_trading_days": horizon_days,
        "predicted_return_pct": None,
        "as_of_date": as_of.strftime("%Y-%m-%d"),
        "held_by_sentiment": False,
        "sentiment_window": None,
        "reasons": [],
        "warnings": [],
    }

    if predicted_return_pct is None or not np.isfinite(predicted_return_pct):
        base["reasons"].append("Prediksi belum tersedia, sinyal tidak dihitung.")
        return base

    r = float(predicted_return_pct)
    t = SIGNAL_THRESHOLD_PCT

    try:
        window = sentiment_window_stats(as_of)
    except Exception:
        window = None

    n = window["n"] if window else 0
    neg_ratio = (window or {}).get("negative_ratio") or 0.0
    pos_ratio = (window or {}).get("positive_ratio") or 0.0

    reasons = []
    signal = "HOLD"
    held = False

    if r >= t:
        signal = "BUY"
        reasons.append(f"Prediksi perubahan {r:+.2f}% mencapai ambang +{t:g}%.")

        if n > 0 and neg_ratio >= SENTIMENT_HOLD_RATIO:
            signal, held = "HOLD", True
            reasons.append(
                f"BUY ditahan: berita negatif {neg_ratio * 100:.1f}% dari {n} berita "
                f"({SENTIMENT_WINDOW_DAYS} hari) mencapai {SENTIMENT_HOLD_RATIO * 100:.0f}%."
            )

    elif r <= -t:
        signal = "SELL"
        reasons.append(f"Prediksi perubahan {r:+.2f}% mencapai ambang -{t:g}%.")

        if n > 0 and pos_ratio >= SENTIMENT_HOLD_RATIO:
            signal, held = "HOLD", True
            reasons.append(
                f"SELL ditahan: berita positif {pos_ratio * 100:.1f}% dari {n} berita "
                f"({SENTIMENT_WINDOW_DAYS} hari) mencapai {SENTIMENT_HOLD_RATIO * 100:.0f}%."
            )

    else:
        reasons.append(f"Prediksi perubahan {r:+.2f}% berada di antara -{t:g}% dan +{t:g}%.")

    if n == 0:
        reasons.append(
            f"Tidak ada berita FinBERT dalam {SENTIMENT_WINDOW_DAYS} hari sampai "
            f"{base['as_of_date']}, penyaring sentimen tidak aktif."
        )
    elif not held:
        reasons.append(
            f"Penyaring sentimen tidak menahan sinyal ({n} berita: "
            f"negatif {neg_ratio * 100:.1f}%, positif {pos_ratio * 100:.1f}%)."
        )

    warnings = ["Indikasi dari aturan, bukan keluaran langsung XGBoost atau FinBERT, dan bukan saran investasi."]

    if horizon_days != 21:
        warnings.append(
            f"Ambang ±{t:g}% di laporan dirancang untuk prediksi 21 hari perdagangan; "
            f"model yang terpasang memprediksi {horizon_days} hari."
        )

    base.update({
        "signal": signal,
        "predicted_return_pct": r,
        "held_by_sentiment": held,
        "sentiment_window": window,
        "reasons": reasons,
        "warnings": warnings,
    })

    return base


def model_diagnostics():

    df = pd.read_csv(RETURN_RESULTS)

    close = pd.to_numeric(df["Close"], errors="coerce")
    actual = pd.to_numeric(df["target_next_close"], errors="coerce")
    predicted = pd.to_numeric(df["prediction"], errors="coerce")

    valid = close.notna() & actual.notna() & predicted.notna()

    df, close, actual, predicted = (
        df.loc[valid], close.loc[valid], actual.loc[valid], predicted.loc[valid]
    )

    actual_ret = (actual / close - 1) * 100
    pred_ret = (predicted / close - 1) * 100

    mae_model = float(np.mean(np.abs(actual - predicted)))
    mae_base = float(np.mean(np.abs(actual - close)))

    up_rate = float((actual_ret > 0).mean())
    dir_acc = float((np.sign(actual_ret) == np.sign(pred_ret)).mean())

    corr = float(np.corrcoef(actual_ret, pred_ret)[0, 1])

    return {
        "source": RETURN_RESULTS.name,
        "rows": int(len(df)),
        "period_start": str(df["Date"].iloc[0]),
        "period_end": str(df["Date"].iloc[-1]),
        "mae_model": mae_model,
        "mae_baseline": mae_base,
        "beats_baseline": mae_model < mae_base,
        "mean_predicted_return_pct": float(pred_ret.mean()),
        "mean_actual_return_pct": float(actual_ret.mean()),
        "correlation": corr,
        "directional_accuracy": dir_acc * 100,
        "always_up_accuracy": up_rate * 100,
    }


# =========================================
# VALIDATION
# =========================================

def validation_payload():

    if not RETURN_RESULTS.exists():
        raise FileNotFoundError("return_predictions.csv tidak ditemukan.")

    df = pd.read_csv(RETURN_RESULTS)

    required = ["Date", "Close", "target_next_close", "prediction"]

    missing = [c for c in required if c not in df.columns]

    if missing:
        raise ValueError(f"Kolom validasi tidak lengkap: {missing}")

    actual = pd.to_numeric(df["target_next_close"], errors="coerce")
    predicted = pd.to_numeric(df["prediction"], errors="coerce")
    baseline = pd.to_numeric(df["Close"], errors="coerce")

    valid = actual.notna() & predicted.notna() & baseline.notna()

    df = df.loc[valid].copy()
    actual = actual.loc[valid].to_numpy()
    predicted = predicted.loc[valid].to_numpy()
    baseline = baseline.loc[valid].to_numpy()

    if len(df) == 0:
        raise ValueError("Data validasi kosong.")

    mae = float(np.mean(np.abs(actual - predicted)))
    rmse = float(np.sqrt(np.mean((actual - predicted) ** 2)))
    baseline_mae = float(np.mean(np.abs(actual - baseline)))

    return {
        "source": RETURN_RESULTS.name,
        "evaluation_type": "temporal_holdout",
        "metrics": {
            "mae_model": mae,
            "rmse_model": rmse,
            "mae_baseline": baseline_mae
        },
        "diagnostics": model_diagnostics(),
        "dates": pd.to_datetime(df["Date"]).dt.strftime("%Y-%m-%d").tolist(),
        "actual": actual.tolist(),
        "predicted": predicted.tolist(),
        "baseline": baseline.tolist()
    }


# =========================================
# ROUTES
# =========================================

@app.get("/")
def root():
    return {
        "app": "GoldVision API",
        "version": app.version,
        "status": "running"
    }


@app.get("/api/health")
def health():

    return {
        "status": "ok",
        "assets": {
            "gold_dataset": GOLD_FILE.exists(),
            "news_archive": NEWS_FILE.exists(),
            "market_panel": PANEL_FILE.exists(),
            "xgboost_model": RETURN_MODEL.exists(),
            "prediction_results": RETURN_RESULTS.exists()
        }
    }


@app.get("/api/gold")
def gold():
    return gold_payload()


@app.get("/api/price-history")
def price_history(days: int = Query(1825, ge=1, le=10000)):
    return gold_payload(days)


@app.get("/api/sentiment")
def sentiment():
    return sentiment_payload()


@app.get("/api/news")
def news(
    q: str = "",
    sentiment_filter: str = Query("all", alias="sentiment"),
    category: str = "all",
    limit: int = Query(20000, ge=1, le=25000),
    offset: int = Query(0, ge=0)
):

    df = load_news().copy()

    if q.strip():
        df = df[df["title"].str.contains(
            q, case=False, na=False, regex=False
        )]

    if sentiment_filter != "all":
        df = df[df["sentiment"] == sentiment_filter]

    if category != "all":
        df = df[df["categories"].apply(lambda c: category in c)]

    total = len(df)

    selected = df.iloc[offset:offset + limit]

    items = [
        news_item(offset + i, row)
        for i, (_, row) in enumerate(selected.iterrows())
    ]

    return {
        "source": NEWS_FILE.name,
        "total_records": total,
        "scope": news_scope_info(),
        "items": items
    }


@app.get("/api/market-panel")
def market_panel():

    if not PANEL_FILE.exists():
        raise HTTPException(404, "Market panel tidak ditemukan.")

    df = pd.read_csv(PANEL_FILE)

    if "date" not in df.columns:
        raise HTTPException(500, "Kolom date tidak ditemukan.")

    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df = df.dropna(subset=["date"]).sort_values("date")

    df["date"] = df["date"].dt.strftime("%Y-%m-%d")

    return {
        "source": PANEL_FILE.name,
        "total_records": len(df),
        "history": df.tail(365).replace({np.nan: None}).to_dict("records")
    }


@app.get("/api/dashboard")
def dashboard():

    gold_data = gold_payload()
    sentiment_data = sentiment_payload()

    latest = gold_data["history"][-1]
    previous = (
        gold_data["history"][-2]
        if len(gold_data["history"]) > 1
        else None
    )

    change = None

    if previous and previous["Close"] != 0:
        change = (
            (latest["Close"] - previous["Close"])
            / previous["Close"]
        ) * 100

    prediction = {}

    try:
        prediction = predict_next_day()
    except Exception:
        pass

    as_of = pd.Timestamp(latest["date"])

    recommendation = decision_signal(
        prediction.get("predicted_return_pct"),
        as_of,
        prediction.get("horizon_trading_days", 1),
    )

    try:
        diagnostics = model_diagnostics()
    except Exception:
        diagnostics = None

    return {
        "price": {
            "close": latest["Close"],
            "date": latest["date"],
            "change_1d_percent": change
        },
        "prediction": {
            "predicted_price": prediction.get("predicted_price"),
            "predicted_change_percent": prediction.get("predicted_return_pct"),
            "as_of_date": prediction.get("as_of_date"),
            "target_date": None,
            "horizon_trading_days": 1
        },
        "recommendation": recommendation,
        "model_diagnostics": diagnostics,
        "sentiment": {
            "total": sentiment_data["total_records"],
            "counts": sentiment_data["counts"],
            "percent": sentiment_data["percent"]
        },
        "macro": {},
        "data_source": gold_data["source"]
    }


@app.get("/api/signal")
def signal():

    pred = predict_next_day()
    as_of = pd.Timestamp(pred["as_of_date"])

    return decision_signal(
        pred["predicted_return_pct"], as_of, pred["horizon_trading_days"]
    )


@app.get("/api/forecast/next-day")
def forecast_next_day():

    try:
        return predict_next_day()
    except Exception as exc:
        raise HTTPException(503, str(exc))


@app.get("/api/forecast")
def forecast():

    try:
        result = get_forecast_page()

        if result.get("data_status") != "ready":
            raise HTTPException(
                status_code=503,
                detail=result.get(
                    "message",
                    "Data walk-forward belum tersedia."
                )
            )

        return result

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Gagal memuat walk-forward validation: {str(exc)}"
        )


@app.get("/api/validation")
def validation():

    return validation_payload()



@app.get("/api/live")
def live():

    try:
        # Ambil harga Gold Futures dari Yahoo Finance
        ticker = yf.Ticker("GC=F")

        history = ticker.history(
            period="5d",
            interval="1m",
            auto_adjust=False,
            prepost=True
        )

        # Jika interval 1 menit tidak tersedia, coba 5 menit
        if history.empty:
            history = ticker.history(
                period="5d",
                interval="5m",
                auto_adjust=False,
                prepost=True
            )

        if history.empty:
            raise HTTPException(
                status_code=503,
                detail="Yahoo Finance tidak menyediakan data harga live."
            )

        latest_quote = history["Close"]

        if isinstance(latest_quote, pd.DataFrame):
            latest_quote = latest_quote.iloc[:, 0]

        latest_quote = latest_quote.dropna()

        if latest_quote.empty:
            raise HTTPException(
                status_code=503,
                detail="Harga live tidak tersedia."
            )

        harga_live = float(latest_quote.iloc[-1])
        waktu_quote = pd.Timestamp(latest_quote.index[-1])

        # Ambil harga penutupan dari dataset historis
        gold_data = gold_payload()
        harga_penutupan = float(gold_data["latest_close"])

        # Jalankan prediksi XGBoost
        prediction = predict_next_day()

        prediksi_persen = float(
            prediction["predicted_return_pct"]
        )

        # Prediksi harga menggunakan harga live sebagai basis
        harga_prediksi = harga_live * (
            1 + prediksi_persen / 100
        )

        # Hitung rekomendasi BUY / HOLD / SELL
        recommendation = decision_signal(
            prediksi_persen,
            waktu_quote.tz_localize(None)
            if waktu_quote.tzinfo is not None
            else waktu_quote,
            prediction.get("horizon_trading_days", 1)
        )

        return {
            "available": True,
            "source": "Yahoo Finance",
            "symbol": "GC=F",

            "harga_live": round(harga_live, 2),
            "harga_penutupan": round(harga_penutupan, 2),

            "prediksi_persen": round(prediksi_persen, 4),
            "harga_prediksi": round(harga_prediksi, 2),

            "sinyal": recommendation["signal"],

            "waktu_quote": waktu_quote.isoformat(),
            "latest_date": gold_data["latest_date"],

            "recommendation": recommendation,
            "model": prediction["model"]
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Gagal mengambil data live: {str(exc)}"
        )
