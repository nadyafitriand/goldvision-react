"""Proyeksi horizon panjang untuk Dashboard (1 sampai 12 bulan).

Estimasi dibangun dengan mengulang prediksi XGBoost per horizon
(21 hari perdagangan) sebanyak N kali lalu meng-compound hasilnya.
Titik acuan selalu baris penutupan terakhir (bukan harga live).
Hanya perkiraan, bukan jaminan pasar.
"""
import pandas as pd

from config import HORIZON, PROYEKSI_MAX_BULAN, PROYEKSI_MIN_BULAN
from live_service import daily_state
from processing.features import FEAT, build_frame

TRADING_DAYS_PER_MONTH = HORIZON


def _build_long_horizon(months=3):
    """Prediksi untuk horizon beberapa bulan ke depan.

    Setiap langkah = HORIZON hari perdagangan (= 1 bulan). Return
    di-compound dari harga acuan saat ini sebanyak ``months`` kali.
    """
    months = max(
        PROYEKSI_MIN_BULAN,
        min(int(months or PROYEKSI_MIN_BULAN), PROYEKSI_MAX_BULAN),
    )
    prices, cpi, model = daily_state()
    frame = build_frame(prices, cpi)

    latest = frame.dropna(subset=FEAT).iloc[-1]
    base_price = float(latest["close"])
    base_date = latest["date"]
    base_return = float(
        model.predict(pd.DataFrame([latest[FEAT]]))[0]
    )

    steps = []

    for step in range(1, months + 1):
        # Compound return antar horizon sehingga efek kumulatif
        # ditangkap secara eksplisit. Setiap langkah mengasumsikan
        # pasar mengikuti pola return yang sama dengan prediksi awal.
        factor = (1 + base_return) ** step
        step_return = factor - 1
        step_price = round(base_price * factor, 2)
        target = pd.bdate_range(
            base_date, periods=HORIZON * step + 1
        )[-1]

        steps.append({
            "bulan_ke": step,
            "tanggal_acuan": str(base_date.date()),
            "tanggal_target": str(target.date()),
            "harga_awal": round(base_price, 2),
            "harga_prediksi": step_price,
            "return_prediksi_persen": round(step_return * 100, 2),
        })

    summary = {
        "bulan": months,
        "horizon_hari": HORIZON * months,
        "tanggal_acuan": str(base_date.date()),
        "tanggal_target": str(steps[-1]["tanggal_target"]) if steps else None,
        "harga_awal": round(base_price, 2),
        "harga_prediksi": steps[-1]["harga_prediksi"] if steps else None,
        "return_prediksi_persen": round((steps[-1]["return_prediksi_persen"] if steps else 0), 2),
        "return_per_langkah_persen": round(base_return * 100, 2),
        "langkah_per_bulan": HORIZON,
        "cpi_yoy_persen": round(float(latest["cpi_yoy_pct"]), 2),
    }

    return {
        "data_status": "ready",
        "bulan": months,
        "summary": summary,
        "series": steps,
        "catatan": [
            "Prediksi horizon panjang dibangun dengan meng-compound hasil XGBoost per 21 hari.",
            "Hanya perkiraan berbasis data historis harga dan CPI, bukan jaminan pasar.",
            "Semakin panjang horizon, semakin besar ketidakpastian kumulatif.",
        ],
    }


def get_projection(months=PROYEKSI_MIN_BULAN):
    """Payload proyeksi 1-12 bulan untuk Dashboard."""
    try:
        return _build_long_horizon(months=int(months))
    except Exception as exc:
        return {
            "data_status": "not_ready",
            "bulan": months,
            "message": f"Prediksi horizon panjang gagal: {exc}",
        }
