
import datetime as dt
import threading
import time

import pandas as pd

from config import (ANCHOR_DATE, HORIZON, PRICE_PATH, THRESH)
from models.model import make_model, usable_rows
from processing.features import FEAT, build_frame, load_cpi, load_prices
from services.dashboard_service import sentiment_shares, sentiment_window
from services.recommendation import build_recommendation

LIVE_TTL = 30
MODEL_TTL = 6 * 3600
FRESH_MINUTES = 30

_lock = threading.RLock()

_state = {
    "result": None,
    "ts": 0,
    "model": None,
    "model_ts": 0,
    "prices": None,
    "cpi": None,
    "source": None,
    "yahoo_error": None
}


def flatten_columns(df):
    df = df.copy()

    if isinstance(df.columns, pd.MultiIndex):
        df.columns = [
            str(col[0]).lower()
            for col in df.columns
        ]
    else:
        df.columns = [
            str(col).lower()
            for col in df.columns
        ]

    return df


def yahoo_daily_prices():

    import yfinance as yf

    ticker = yf.Ticker("GC=F")

    raw = ticker.history(
        period="5y",
        interval="1d",
        auto_adjust=False,
        actions=False
    )

    if raw.empty:
        raise ValueError("Yahoo Finance tidak mengirim data historis.")

    raw = flatten_columns(raw).reset_index()

    raw.columns = [
        str(c).lower()
        for c in raw.columns
    ]

    date_col = (
        "date" if "date" in raw.columns
        else "datetime"
    )

    if "volume" not in raw.columns:
        raw["volume"] = 0

    raw["date"] = pd.to_datetime(
        raw[date_col],
        errors="coerce",
        utc=True
    )

    raw["date"] = (
        raw["date"]
        .dt.tz_convert("America/New_York")
        .dt.tz_localize(None)
        .dt.normalize()
    )

    for col in [
        "open", "high", "low", "close", "volume"
    ]:
        raw[col] = pd.to_numeric(
            raw[col],
            errors="coerce"
        )

    raw = raw.dropna(
        subset=["date", "close"]
    )

    raw = raw[raw["close"] > 0]

    raw = (
        raw.drop_duplicates("date", keep="last")
        .sort_values("date")
        .reset_index(drop=True)
    )

    if len(raw) < 200:
        raise ValueError(
            f"Histori Yahoo tidak cukup: {len(raw)} baris."
        )

    raw = raw[
        ["date", "open", "high", "low", "close", "volume"]
    ]

    # Data historis dan keputusan berhenti di tanggal acuan yang sama dengan
    # dataset lokal dan artefak model. Baris setelah tanggal acuan
    # diabaikan supaya penutupan terakhir selalu konsisten.
    anchor = pd.Timestamp(ANCHOR_DATE)

    raw = raw[raw["date"] <= anchor].reset_index(drop=True)

    if len(raw) < 200:
        raise ValueError(
            f"Histori Yahoo sampai {ANCHOR_DATE} tidak cukup: {len(raw)} baris."
        )

    return raw



def get_intraday_quote():
    import yfinance as yf

    ticker = yf.Ticker("GC=F")

    # Coba beberapa interval karena Yahoo kadang
    # tidak menyediakan candle 1 menit.
    attempts = [
        ("1d", "1m"),
        ("1d", "5m"),
        ("5d", "15m"),
        ("5d", "1h"),
    ]

    errors = []

    for period, interval in attempts:
        try:
            raw = ticker.history(
                period=period,
                interval=interval,
                prepost=True,
                auto_adjust=False,
                actions=False
            )

            if raw is None or raw.empty:
                continue

            raw = flatten_columns(raw)
            raw = raw.dropna(subset=["close"])

            if raw.empty:
                continue

            price = float(raw["close"].iloc[-1])

            if not pd.notna(price) or price <= 0:
                continue

            timestamp = pd.Timestamp(raw.index[-1])

            if timestamp.tzinfo is None:
                timestamp = timestamp.tz_localize(
                    "America/New_York"
                )

            timestamp_utc = timestamp.tz_convert("UTC")

            age = (
                pd.Timestamp.now(tz="UTC") - timestamp_utc
            ).total_seconds() / 60

            age = max(0, age)

            return {
                "price": price,
                "timestamp": timestamp.isoformat(),
                "age": round(age, 1),
                "interval": interval,
                "status": (
                    "live" if age <= FRESH_MINUTES
                    else "delayed"
                )
            }

        except Exception as exc:
            errors.append(str(exc))

    raise ValueError(
        "Semua interval Yahoo Finance gagal: "
        + "; ".join(errors)[-500:]
    )


def refresh_model():
    """Siapkan model produksi dari dataset historis yang sama dengan artefak.

    Dataset lokal (CSV Yahoo Finance) dipotong di ``ANCHOR_DATE`` oleh
    ``processing.features.load_prices``, sehingga baris terakhir selalu sama
    dengan data historis yang dipakai grafik, artefak ``metrics.json``, dan
    keputusan BUY/HOLD/SELL. Data Yahoo yang diunduh ulang hanya dipakai
    bila dataset lokal tidak tersedia.
    """

    yahoo_error = None

    try:
        prices = load_prices(PRICE_PATH)
        source = (
            "Yahoo Finance GC=F "
            f"(historis lokal s.d. {ANCHOR_DATE})"
        )
    except Exception as exc:

        yahoo_error = str(exc)

        prices = None

        source = "CSV lokal (fallback)"

    if prices is None or len(prices) < 200:
        try:
            prices = yahoo_daily_prices()
            source = (
                "Yahoo Finance GC=F "
                f"(unduhan s.d. {ANCHOR_DATE})"
            )
        except Exception as exc:
            raise ValueError(
                "Data historis tidak cukup untuk model: "
                + str(exc)[:200]
            )

    if len(prices) < 200:
        raise ValueError(
            "Data historis tidak cukup untuk model."
        )

    cpi = load_cpi()

    frame = build_frame(prices, cpi)

    train = usable_rows(frame)

    if train is None or len(train) < 100:
        raise ValueError(
            "Data training tidak mencukupi."
        )

    model = make_model()

    model.fit(
        train[FEAT],
        train["target_return"]
    )

    _state.update({
        "model": model,
        "model_ts": time.time(),
        "prices": prices,
        "cpi": cpi,
        "source": source,
        "yahoo_error": yahoo_error
    })


def predict_price(prices, cpi, model):
    """Perkiraan dari baris penutupan terakhir.

    Harga intraday tidak pernah masuk ke perhitungan: titik acuan selalu
    baris historis terakhir (penutupan terakhir).
    """
    data = prices.copy().reset_index(drop=True)

    frame = build_frame(data, cpi)

    valid = frame.dropna(subset=FEAT)

    if valid.empty:
        raise ValueError(
            "Fitur prediksi tidak tersedia."
        )

    latest = valid.iloc[-1]

    predicted_return = float(
        model.predict(
            pd.DataFrame([latest[FEAT]])
        )[0]
    )

    current = float(latest["close"])

    return {
        "date": pd.Timestamp(latest["date"]),
        "price": current,
        "r": predicted_return,
        "pred": current * (1 + predicted_return),
        "cpi": float(latest["cpi_yoy_pct"])
    }


def compute_live(force=False):

    now = time.time()

    with _lock:

        if (
            not force
            and _state["result"]
            and now - _state["ts"] < LIVE_TTL
        ):
            return _state["result"]

        try:

            # Refresh model maksimal setiap 6 jam.
            if (
                _state["model"] is None
                or now - _state["model_ts"] > MODEL_TTL
            ):
                refresh_model()

            prices = _state["prices"]
            cpi = _state["cpi"]
            model = _state["model"]

            quote = None
            quote_error = None

            try:
                quote = get_intraday_quote()
            except Exception as exc:
                quote_error = str(exc)

            last_close = float(prices["close"].iloc[-1])

            previous_close = float(
                prices["close"].iloc[-2]
            )

            live = quote["price"] if quote else None

            # Semua perhitungan memakai penutupan terakhir.
            # Harga live hanya ditampilkan sebagai informasi tertunda.
            prediction = predict_price(prices, cpi, model)

            today = pd.Timestamp.now(
                tz="America/New_York"
            ).date()

            last_day = pd.Timestamp(
                prices["date"].iloc[-1]
            ).date()

            baseline = (
                previous_close
                if quote and last_day == today
                else last_close
            )

            current = (
                live
                if live is not None
                else last_close
            )

            change = (
                (current - baseline) / baseline * 100
                if baseline else 0
            )

            # Penahan sentimen 30 hari relatif terhadap tanggal acuan
            # (tanggal penutupan terakhir), bukan terhadap hari ini.
            window = sentiment_window(prediction["date"])

            negative, positive, _ = sentiment_shares(
                prediction["date"]
            )

            recommendation = build_recommendation(
                prediction["r"] * 100,
                negative,
                positive,
                window=window
            )

            target = pd.bdate_range(
                prediction["date"],
                periods=HORIZON + 1
            )[-1]

            quote_status = (
                quote["status"]
                if quote
                else "close"
            )

            quote_label = {
                "live": "Intraday terbaru",
                "delayed": "Intraday tertunda",
                "close": "Penutupan terakhir"
            }[quote_status]

            notes = [
                f"Ambang sinyal ±{THRESH}% untuk {HORIZON} hari perdagangan.",
                "Instrumen: Gold Futures GC=F, bukan harga spot XAU/USD.",
                "Harga live hanya informasi tertunda, tidak dipakai untuk menghitung sinyal.",
                "Data Yahoo Finance dapat mengalami keterlambatan.",
                "Hasil model bukan jaminan keuntungan atau saran investasi."
            ]

            if quote_error:
                notes.append(
                    "Quote intraday gagal: " + quote_error[:150]
                )

            if _state["yahoo_error"]:
                notes.append(
                    "Histori Yahoo gagal, menggunakan CSV lokal."
                )

            result = {
                "status": "ok",

                "quote_status": quote_status,
                "quote_label": quote_label,

                "quote_timestamp": (
                    quote["timestamp"] if quote else None
                ),

                "quote_age_minutes": (
                    quote["age"] if quote else None
                ),

                "updated_at": dt.datetime.now(
                    dt.timezone.utc
                ).isoformat(timespec="seconds"),

                "sumber": _state["source"],
                "symbol": "GC=F",

                # Harga live: informasi tertunda saja.
                "harga_live": (
                    round(live, 2)
                    if live is not None
                    else None
                ),

                # Dasar keputusan: baris historis terakhir.
                "tanggal_penutupan": str(last_day),

                "harga_penutupan": round(last_close, 2),

                "perubahan_hari_ini_persen": round(change, 2),

                "perkiraan_persen": round(
                    prediction["r"] * 100, 2
                ),

                "harga_perkiraan": round(
                    prediction["pred"], 2
                ),

                "target_date": str(target.date()),

                "sinyal_penutupan": recommendation["signal"],

                "sinyal": recommendation["signal"],

                "alasan": recommendation.get(
                    "reasons", []
                ),

                "sentimen_30_hari": window,

                "cpi_yoy_persen": round(
                    prediction["cpi"], 2
                ),

                "catatan": notes
            }

            _state["result"] = result
            _state["ts"] = now

            return result

        except Exception as exc:

            return {
                "status": "error",
                "quote_status": "unavailable",
                "message": (
                    f"{type(exc).__name__}: {exc}"
                ),
                "updated_at": dt.datetime.now(
                    dt.timezone.utc
                ).isoformat(timespec="seconds")
            }
        


def daily_state():
    """Harga harian, CPI, dan model terbaru."""

    with _lock:
        if (
            _state["model"] is None
            or time.time() - _state["model_ts"] > MODEL_TTL
        ):
            refresh_model()

        return (
            _state["prices"],
            _state["cpi"],
            _state["model"]
        )
