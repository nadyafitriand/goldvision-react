"""Halaman Price Forecast: walk-forward validation dan prediksi terbaru.

Semua angka evaluasi (MAE, RMSE, akurasi arah, MAE tanpa CPI, tabel per fold)
dibaca dari satu artefak ``artifacts/metrics.json`` hasil satu run pelatihan.
Periode uji diurutkan dari yang terlama (fold 1) ke terbaru (fold 4).
Grafik utama menampilkan fold 4, yaitu periode uji paling baru.
"""
import json
import threading
import time

import pandas as pd

from config import FORECAST_PATH, HORIZON, METRICS_PATH
from live_service import daily_state
from processing.features import FEAT, build_frame

TTL = 3600
_lock = threading.Lock()
_cache = {"ts": 0.0, "data": None}


def _pred_latest(frame, model):
    latest = frame.dropna(subset=FEAT).iloc[-1]
    r = float(model.predict(pd.DataFrame([latest[FEAT]]))[0])
    price = float(latest["close"])
    target = pd.bdate_range(latest["date"], periods=HORIZON + 1)[-1]
    return {"tanggal_acuan": str(latest["date"].date()), "harga_sekarang": round(price, 2),
            "perubahan_persen": round(r * 100, 2), "harga_prediksi": round(price * (1 + r), 2),
            "tanggal_target": str(target.date()), "cpi_yoy_persen": round(float(latest["cpi_yoy_pct"]), 2)}


def _load_metrics():
    """Isi metrics.json hasil satu run (fallback: latih ulang)."""
    if not METRICS_PATH.exists():
        from models.model import train_all
        train_all()

    return json.loads(METRICS_PATH.read_text(encoding="utf-8"))


def _load_graph():
    """Seri pengujian fold terbaru dari artefak run yang sama."""
    if not FORECAST_PATH.exists():
        return {"dates": [], "aktual": [], "prediksi": [], "baseline": []}

    fc = pd.read_csv(FORECAST_PATH, parse_dates=["date"])

    return {
        "dates": fc["date"].dt.strftime("%Y-%m-%d").tolist(),
        "aktual": [round(float(x), 2) for x in fc["actual"]],
        "prediksi": [round(float(x), 2) for x in fc["predicted"]],
        "baseline": [round(float(x), 2) for x in fc["baseline"]],
    }


def _build():
    metrics = _load_metrics()

    wf = metrics["walk_forward"]

    # Nama varian mengikuti file metrics.json hasil run terbaru.
    model = wf.get("B_dengan_cpi") or wf.get("dengan_cpi")
    tanpa_cpi = wf.get("A_tanpa_cpi") or wf.get("tanpa_cpi")
    baseline = wf["baseline"]

    if model is None or tanpa_cpi is None:
        raise ValueError(
            "metrics.json tidak memuat ringkasan walk-forward."
        )

    # Susun detail per fold agar frontend menampilkan tabel ringkasan.
    periode = []
    for row in metrics.get("per_periode", []):
        periode.append({
            "fold": int(row["fold"]),
            "periode_uji": row["periode_uji"],
            "n_latih": int(row["n_latih"]),
            "n_uji": int(row["n_uji"]),

            "mae_model": round(float(row["B_dengan_cpi_MAE"]), 2),
            "mae_tanpa_cpi": round(float(row["A_tanpa_cpi_MAE"]), 2),
            "mae_baseline": round(float(row["Baseline_MAE"]), 2),

            "rmse_model": round(float(row["B_dengan_cpi_RMSE"]), 2),
            "rmse_tanpa_cpi": round(float(row["A_tanpa_cpi_RMSE"]), 2),
            "rmse_baseline": round(float(row["Baseline_RMSE"]), 2),

            "akurasi_arah": round(float(row["B_dengan_cpi_DA"]) * 100, 1),
            "proporsi_naik": round(float(row["Proporsi_naik"]) * 100, 1),

            "model_lebih_baik": bool(
                row["B_dengan_cpi_MAE"] < row["Baseline_MAE"]
            ),
        })

    ringkasan = {
        "mae_model": round(float(model["MAE"]), 2),
        "mae_tanpa_cpi": round(float(tanpa_cpi["MAE"]), 2),
        "mae_baseline": round(float(baseline["MAE"]), 2),
        "rmse_model": round(float(model["RMSE"]), 2),
        "rmse_baseline": round(float(baseline["RMSE"]), 2),
        "akurasi_arah": round(float(model["akurasi_arah"]) * 100, 1),
        "proporsi_naik": round(float(baseline["akurasi_arah"]) * 100, 1),
        "periode_menang_vs_baseline": int(sum(
            1 for p in periode if p["mae_model"] < p["mae_baseline"]
        )),
        "periode_menang_vs_tanpa_cpi": int(sum(
            1 for p in periode if p["mae_model"] < p["mae_tanpa_cpi"]
        )),
        "jumlah_periode": len(periode),
    }

    prices, cpi, model_fit = daily_state()
    frame = build_frame(prices, cpi)

    return {
        "data_status": "ready",
        "horizon_hari": HORIZON,
        "run_tanggal": metrics.get("run_tanggal"),
        "periode_uji": metrics.get("periode_uji"),
        "data_awal": metrics.get("data_awal"),
        "data_akhir": metrics.get("data_akhir"),
        "prediksi_terbaru": _pred_latest(frame, model_fit),
        "ringkasan": ringkasan,
        "per_periode": periode,
        "grafik": _load_graph(),
        "catatan": [
            "Walk-forward: model dilatih ulang untuk tiap periode, dengan jarak 21 hari antara data latih dan uji.",
            "MAE dalam USD. Semakin kecil semakin baik. Baseline = harga hari ini sebagai prediksi.",
            "Akurasi arah = proporsi prediksi yang benar menebak naik atau turun.",
            "Seluruh angka pada halaman ini dibaca dari artifacts/metrics.json hasil satu run pelatihan.",
        ],
    }


def get_forecast_page():
    """Halaman validasi model (dipakai hanya oleh halaman Validasi Model)."""

    with _lock:
        if _cache["data"] and time.time() - _cache["ts"] < TTL:
            return _cache["data"]

        try:
            data = _build()
        except Exception as exc:
            data = {"data_status": "not_ready", "message": str(exc)}

        _cache.update({"ts": time.time(), "data": data})

    return data
