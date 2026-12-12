"""Menyusun data untuk dashboard dari artefak yang sudah dihitung."""
import json
import threading

import numpy as np
import pandas as pd

from config import (ARTIFACT_DIR, HORIZON, METRICS_PATH, MODEL_PATH, NEWS_LIVE_PATH,
                    NEWS_PATH, NEWS_RAW_PATH, PRICE_PATH, SENT_WINDOW, SENTIMENT_PATH)
from models.model import train_all
from processing.features import FEAT, build_frame, load_cpi, load_prices
from services.recommendation import build_recommendation
from xgboost import XGBRegressor

_lock = threading.Lock()
_cache = {"frame": None, "model": None, "metrics": None, "sent": None,
          "corpus": None, "price_mtime": None, "news_live_mtime": None}
SENTIMENT_KEYS = ["positive", "neutral", "negative"]


def _file_mtime(path):
    try:
        return path.stat().st_mtime if path.exists() else None
    except OSError:
        return None


def _ensure_artifacts():
    if not MODEL_PATH.exists() or not METRICS_PATH.exists():
        train_all()


def _frame_and_model():
    with _lock:
        price_mtime = _file_mtime(PRICE_PATH)
        if _cache["frame"] is None or _cache["price_mtime"] != price_mtime:
            _ensure_artifacts()
            prices = load_prices()
            cpi = load_cpi()
            _cache["frame"] = build_frame(prices, cpi)
            _cache["price_mtime"] = price_mtime
            if _cache["model"] is None:
                m = XGBRegressor()
                m.load_model(str(MODEL_PATH))
                _cache["model"] = m
        return _cache["frame"], _cache["model"]


def _metrics():
    if _cache["metrics"] is None:
        _ensure_artifacts()
        _cache["metrics"] = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    return _cache["metrics"]


def load_sentiment():
    """Gabungkan hasil FinBERT dengan sumber dan tautan dari berita asli."""
    if _cache["sent"] is not None:
        return _cache["sent"]
    if not SENTIMENT_PATH.exists():
        return None
    s = pd.read_csv(SENTIMENT_PATH)
    s["date"] = pd.to_datetime(s["date"], errors="coerce")
    s["title"] = s["title"].astype(str).str.strip()
    if NEWS_PATH.exists():
        n = pd.read_csv(NEWS_PATH, encoding="utf-8-sig")
        n.columns = [str(c).strip().lower() for c in n.columns]
        n["date"] = pd.to_datetime(n["date"], errors="coerce")
        n["title"] = n["title"].astype(str).str.strip()
        keep = ["title", "date"] + [c for c in ["source", "url"] if c in n.columns]
        n = n[keep].drop_duplicates(["title", "date"])
        s = s.merge(n, on=["title", "date"], how="left")
    for c in ["source", "url"]:
        if c not in s:
            s[c] = ""
    s["source"] = s["source"].fillna("").astype(str)
    s["url"] = s["url"].fillna("#").astype(str)
    s["confidence"] = s[["p_positive", "p_neutral", "p_negative"]].max(axis=1)
    _cache["sent"] = s.sort_values("date", ascending=False).reset_index(drop=True)
    return _cache["sent"]


def sentiment_shares(as_of):
    """Proporsi sentimen 30 hari sebelum tanggal acuan (tanggal acuan tidak ikut)."""
    window = sentiment_window(as_of)
    total = int(window["total"])
    if total == 0:
        return None, None, 0
    percent = window["percent"]
    return percent["negative"] / 100, percent["positive"] / 100, total


def load_news_corpus():
    """Seluruh berita yang sudah punya label sentimen.

    Tiga sumber digabung:
    - ``artifacts/news_sentiment.csv``: arsip FinBERT (2022-2025).
    - ``data/news_sentiment_raw.csv``: arsip berita ekonomi penuh (sampai 2026-10).
    - ``data/news_live.csv``: berita Google News real-time.

    Korpus ini hanya dipakai sebagai konteks sentimen (penahan sinyal 30 hari).
    Sentimen tidak pernah menjadi fitur model.
    """
    news_live_mtime = _file_mtime(NEWS_LIVE_PATH)
    if _cache["corpus"] is not None and _cache["news_live_mtime"] == news_live_mtime:
        return _cache["corpus"]

    frames = []

    # 1. Arsip FinBERT.
    arch = load_sentiment()
    if arch is not None:
        a = arch[["date", "title", "sentiment"]].copy()
        a["source"] = "Arsip FinBERT"
        a["origin"] = "arsip"
        frames.append(a)

    # 2. Arsip berita ekonomi dengan label sentimen.
    if NEWS_RAW_PATH.exists():
        raw = pd.read_csv(NEWS_RAW_PATH)
        raw.columns = [str(c).strip().lower() for c in raw.columns]
        if {"date", "title", "sentiment_cat"}.issubset(raw.columns):
            r = pd.DataFrame({
                "date": pd.to_datetime(raw["date"], errors="coerce"),
                "title": raw["title"].astype(str).str.strip(),
                "source": raw["source"].astype(str) if "source" in raw.columns else "Arsip berita",
                "sentiment": raw["sentiment_cat"].astype(str).str.strip().str.lower(),
                "origin": "arsip",
            })
            frames.append(r)

    # 3. Berita real-time.
    if NEWS_LIVE_PATH.exists():
        live = pd.read_csv(NEWS_LIVE_PATH)
        live.columns = [str(c).strip().lower() for c in live.columns]
        if {"date", "title", "sentiment"}.issubset(live.columns):
            l = pd.DataFrame({
                "date": pd.to_datetime(live["date"], errors="coerce"),
                "title": live["title"].astype(str).str.strip(),
                "source": live["source"].astype(str) if "source" in live.columns else "Google News",
                "sentiment": live["sentiment"].fillna("unclassified").astype(str).str.strip().str.lower(),
                "origin": "live",
            })
            frames.append(l)

    if not frames:
        _cache["corpus"] = pd.DataFrame(
            columns=["date", "title", "source", "sentiment", "origin"]
        )
        return _cache["corpus"]

    corpus = pd.concat(frames, ignore_index=True)
    corpus["date"] = pd.to_datetime(corpus["date"], errors="coerce")
    corpus = corpus.dropna(subset=["date"])
    corpus["sentiment"] = corpus["sentiment"].fillna("unclassified").astype(str).str.lower()
    corpus = corpus.drop_duplicates(subset=["title", "date"], keep="first")
    corpus = corpus.sort_values("date", ascending=False).reset_index(drop=True)

    _cache["corpus"] = corpus
    _cache["news_live_mtime"] = news_live_mtime
    return corpus


def sentiment_window(as_of):
    """Ringkasan sentimen pada jendela 30 hari sebelum ``as_of``.

    Jendela dihitung relatif terhadap tanggal acuan (tanggal penutupan
    terakhir), bukan relatif terhadap hari ini.
    """
    t = pd.Timestamp(as_of)
    start = t - pd.Timedelta(days=SENT_WINDOW)

    corpus = load_news_corpus()

    empty = {
        "jendela_hari": SENT_WINDOW,
        "tanggal_acuan": str(t.date()),
        "mulai": str(start.date()),
        "selesai": str((t - pd.Timedelta(days=1)).date()),
        "total": 0,
        "counts": {k: 0 for k in SENTIMENT_KEYS},
        "percent": {k: 0.0 for k in SENTIMENT_KEYS},
        "data_terakhir": None,
    }

    if corpus is None or corpus.empty:
        return empty

    w = corpus[
        (corpus["date"] >= start)
        & (corpus["date"] < t)
        & corpus["sentiment"].isin(SENTIMENT_KEYS)
    ]

    total = int(len(w))

    if total == 0:
        return empty

    counts = {k: int((w["sentiment"] == k).sum()) for k in SENTIMENT_KEYS}
    percent = {k: round(v / total * 100, 1) for k, v in counts.items()}

    return {
        "jendela_hari": SENT_WINDOW,
        "tanggal_acuan": str(t.date()),
        "mulai": str(start.date()),
        "selesai": str((t - pd.Timedelta(days=1)).date()),
        "total": total,
        "counts": counts,
        "percent": percent,
        "data_terakhir": str(w["date"].max().date()),
    }


def predict_latest(frame, model):
    usable = frame.dropna(subset=FEAT)
    latest = usable.iloc[-1]
    r = float(model.predict(pd.DataFrame([latest[FEAT]]))[0])
    price = float(latest["close"])
    target = pd.bdate_range(latest["date"], periods=HORIZON + 1)[-1]
    return {"date": latest["date"], "close": price, "pred_ret": r,
            "pred_close": price * (1 + r), "target": target,
            "cpi": float(latest["cpi_yoy_pct"])}


def get_dashboard():
    try:
        frame, model = _frame_and_model()
        p = predict_latest(frame, model)
        prev = float(frame["close"].iloc[-2])
        window = sentiment_window(p["date"])
        neg, pos, n = sentiment_shares(p["date"])
        rec = build_recommendation(
            p["pred_ret"] * 100, neg, pos, window=window
        )
        sent = load_sentiment()
        counts = sent["sentiment"].value_counts() if sent is not None else pd.Series(dtype=int)
        total = int(counts.sum())
        dist = {k: int(counts.get(k, 0)) for k in SENTIMENT_KEYS}
        pct = {k: round(v / total * 100, 2) if total else 0.0 for k, v in dist.items()}
        return {
            "data_status": "ready",
            "messages": [],
            "price": {"date": str(p["date"].date()), "close": round(p["close"], 2),
                      "change_1d_percent": round((p["close"] - prev) / prev * 100, 2),
                      "data_rows": int(len(frame))},
            "prediction": {"as_of_date": str(p["date"].date()),
                           "target_date": str(p["target"].date()),
                           "horizon_trading_days": HORIZON,
                           "current_price": round(p["close"], 2),
                           "predicted_price": round(p["pred_close"], 2),
                           "predicted_change_percent": round(p["pred_ret"] * 100, 2)},
            "sentiment": {"total": total, "counts": dist, "percent": pct,
                          "window_30_hari": window,
                          "periode": f"{sent['date'].min().date()} s.d. {sent['date'].max().date()}"
                          if sent is not None and total else None},
            "macro": _macro(p["date"]),
            "recommendation": rec,
        }
    except Exception as exc:
        return {"data_status": "not_ready", "messages": [str(exc)], "price": None,
                "prediction": None, "sentiment": None, "macro": None, "recommendation": None}


def _macro(as_of):
    cpi = load_cpi()
    rel = cpi[cpi["release_date"] <= pd.Timestamp(as_of)]
    if rel.empty:
        return None
    last = rel.iloc[-1]
    return {"period": last["period"].strftime("%Y-%m"),
            "release_date": last["release_date"].strftime("%Y-%m-%d"),
            "release_source": "estimasi_konservatif",
            "cpi_index": round(float(last["cpi"]), 3),
            "cpi_yoy_percent": round(float(last["cpi_yoy_pct"]), 2)}


def get_price_history(days=180):
    frame, _ = _frame_and_model()
    d = frame.tail(days)
    return {"data_status": "ready",
            "dates": d["date"].dt.strftime("%Y-%m-%d").tolist(),
            "closes": [round(float(x), 2) for x in d["close"]]}


def get_forecast():
    try:
        m = _metrics()
        fc = pd.read_csv(ARTIFACT_DIR / "forecast_test.csv", parse_dates=["date"])
        wf = m["walk_forward"]
        return {
            "data_status": "ready",
            "horizon_days": HORIZON,
            "metrics": {
                "model": {"MAE": round(wf["B_dengan_cpi"]["MAE"], 2), "RMSE": round(wf["B_dengan_cpi"]["RMSE"], 2)},
                "baseline_last_price": {"MAE": round(wf["baseline"]["MAE"], 2), "RMSE": round(wf["baseline"]["RMSE"], 2)},
                "directional_accuracy": round(wf["B_dengan_cpi"]["akurasi_arah"], 4),
                "tanpa_cpi_MAE": round(wf["A_tanpa_cpi"]["MAE"], 2),
                "uji_21_hari": m["uji_21_hari_rata2"],
                "per_periode": m["per_periode"],
            },
            "test_series": {
                "dates": fc["date"].dt.strftime("%Y-%m-%d").tolist(),
                "actual": [round(float(x), 2) for x in fc["actual"]],
                "predicted": [round(float(x), 2) for x in fc["predicted"]],
                "baseline": [round(float(x), 2) for x in fc["baseline"]],
            },
            "note": f"Walk-forward: data {m['data_awal']} s.d. {m['data_akhir']}.",
        }
    except Exception as exc:
        return {"data_status": "not_ready", "message": str(exc)}


def get_sentiment():
    s = load_sentiment()
    if s is None:
        return {"data_status": "not_ready", "message": "Hasil FinBERT belum tersedia."}
    total = len(s)
    counts = s["sentiment"].value_counts()
    dist = {k: int(counts.get(k, 0)) for k in SENTIMENT_KEYS}
    pct = {k: round(v / total * 100, 2) for k, v in dist.items()}
    daily = (s.assign(day=s["date"].dt.strftime("%Y-%m-%d"))
             .groupby(["day", "sentiment"]).size().unstack(fill_value=0).sort_index())
    for k in SENTIMENT_KEYS:
        if k not in daily:
            daily[k] = 0
    trend = [{"date": d, **{k: int(r[k]) for k in SENTIMENT_KEYS}} for d, r in daily.iterrows()]
    return {"data_status": "ready",
            "summary": {"total": total, "counts": dist, "percent": pct},
            "trend": trend[-60:]}


def get_news(q="", category="", sentiment=""):
    s = load_sentiment()
    if s is None:
        return {"data_status": "not_ready", "message": "Hasil FinBERT belum tersedia.",
                "categories": [], "items": []}
    items = s
    if q:
        mask = (items["title"].str.contains(q, case=False, na=False)
                | items["source"].astype(str).str.contains(q, case=False, na=False))
        items = items[mask]
    if category:
        items = items[items["category"].astype(str).str.lower() == category.lower()]
    if sentiment:
        items = items[items["sentiment"] == sentiment.lower()]
    items = items.head(200).copy()
    items["date"] = items["date"].dt.strftime("%Y-%m-%d")
    recs = items[["date", "title", "source", "url", "category", "sentiment", "confidence",
                  "p_positive", "p_neutral", "p_negative"]].fillna("").to_dict(orient="records")
    cats = sorted(c for c in s["category"].dropna().astype(str).unique() if c)
    return {"data_status": "ready", "categories": cats, "items": recs}
