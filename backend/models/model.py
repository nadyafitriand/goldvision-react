"""Model XGBoost, evaluasi walk-forward, uji 21 hari, dan pelatihan penuh."""
import datetime as dt
import json

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error
from xgboost import XGBRegressor

from config import (ARTIFACT_DIR, EMBARGO, FORECAST_PATH, HORIZON, METRICS_PATH,
                    MODEL_PATH, N_FOLDS, TEST_SIZE, UJI_CUTOFFS)
from processing.features import BASE, FEAT, build_frame, load_cpi, load_prices


def make_model():
    return XGBRegressor(n_estimators=300, max_depth=3, learning_rate=0.03,
                        subsample=0.8, colsample_bytree=0.8, random_state=42)


def usable_rows(frame):
    return frame.dropna(subset=FEAT + ["target_return"]).reset_index(drop=True)


def walk_forward(frame, variants):
    data = usable_rows(frame)
    n = len(data)
    rows, store = [], {v: [] for v in variants}
    for k in range(N_FOLDS):
        te_end = n - k * TEST_SIZE
        te_start = te_end - TEST_SIZE
        tr_end = te_start - EMBARGO
        tr, te = data.iloc[:tr_end], data.iloc[te_start:te_end]
        fold = N_FOLDS - k
        ac = te["target_close"].values
        row = {"fold": fold,
               "periode_uji": f"{te['date'].min().date()} s.d. {te['date'].max().date()}",
               "n_latih": int(len(tr)), "n_uji": int(len(te)),
               "Baseline_MAE": float(mean_absolute_error(ac, te["close"].values)),
               "Baseline_RMSE": float(mean_squared_error(ac, te["close"].values) ** 0.5),
               "Proporsi_naik": float((te["target_return"] > 0).mean())}
        for v, cols in variants.items():
            m = make_model().fit(tr[cols], tr["target_return"])
            pr = m.predict(te[cols])
            pc = te["close"].values * (1 + pr)
            row[f"{v}_MAE"] = float(mean_absolute_error(ac, pc))
            row[f"{v}_RMSE"] = float(mean_squared_error(ac, pc) ** 0.5)
            row[f"{v}_DA"] = float(((pr > 0) == (te["target_return"].values > 0)).mean())
            store[v].append(pd.DataFrame({"fold": fold, "date": te["date"].values,
                                          "close": te["close"].values, "pred_ret": pr,
                                          "pred_close": pc, "act_close": ac}))
        rows.append(row)
    wf = pd.DataFrame(rows).sort_values("fold").reset_index(drop=True)
    return wf, {v: pd.concat(s).reset_index(drop=True) for v, s in store.items()}


def uji_21(frame, cutoffs=UJI_CUTOFFS):
    f = frame.copy()
    f["target_date"] = f["date"].shift(-HORIZON)
    f = f.dropna(subset=FEAT + ["target_return", "target_date"]).reset_index(drop=True)
    out = []
    for c in cutoffs:
        c = pd.Timestamp(c)
        tr = f[f["target_date"] <= c]
        te = f[f["date"] > c].head(HORIZON)
        ac = te["target_close"].values
        row = {"cutoff": str(c.date()), "n_latih": int(len(tr)), "n_uji": int(len(te)),
               "MAE_baseline": float(mean_absolute_error(ac, te["close"].values)),
               "Proporsi_naik": float((te["target_return"] > 0).mean())}
        for v, cols in {"tanpa_cpi": BASE, "dengan_cpi": FEAT}.items():
            m = make_model().fit(tr[cols], tr["target_return"])
            pr = m.predict(te[cols])
            pc = te["close"].values * (1 + pr)
            row[f"MAE_{v}"] = float(mean_absolute_error(ac, pc))
            row[f"DA_{v}"] = float(((pr > 0) == (te["target_return"].values > 0)).mean())
        out.append(row)
    return pd.DataFrame(out)



def train_all(prices=None, cpi=None):
    """Latih model penuh, evaluasi 4-fold walk-forward dan ablation CPI."""
    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)

    prices = load_prices() if prices is None else prices
    cpi = load_cpi() if cpi is None else cpi

    frame = build_frame(prices, cpi)
    data = usable_rows(frame)

    # Pastikan empat fold dapat dijalankan dengan data yang cukup.
    required = N_FOLDS * TEST_SIZE + EMBARGO + 1

    if len(data) < required:
        raise ValueError(
            f"Data tidak cukup untuk {N_FOLDS} fold. "
            f"Minimal {required} baris valid, tersedia {len(data)}."
        )

    # Model produksi menggunakan seluruh fitur.
    model = make_model().fit(data[FEAT], data["target_return"])
    model.save_model(str(MODEL_PATH))

    # Dua eksperimen identik, perbedaannya hanya fitur CPI.
    variants = {
        "A_tanpa_cpi": BASE,
        "B_dengan_cpi": FEAT,
    }

    wf, store = walk_forward(frame, variants)

    if len(wf) != N_FOLDS:
        raise ValueError(
            f"Walk-forward menghasilkan {len(wf)} fold, "
            f"seharusnya {N_FOLDS}."
        )

    u21 = uji_21(frame)

    # Rata-rata performa masing-masing model.
    summary = {
        "tanpa_cpi": {
            "MAE": float(wf["A_tanpa_cpi_MAE"].mean()),
            "RMSE": float(wf["A_tanpa_cpi_RMSE"].mean()),
            "akurasi_arah": float(wf["A_tanpa_cpi_DA"].mean()),
        },
        "dengan_cpi": {
            "MAE": float(wf["B_dengan_cpi_MAE"].mean()),
            "RMSE": float(wf["B_dengan_cpi_RMSE"].mean()),
            "akurasi_arah": float(wf["B_dengan_cpi_DA"].mean()),
        },
        "baseline": {
            "MAE": float(wf["Baseline_MAE"].mean()),
            "RMSE": float(wf["Baseline_RMSE"].mean()),
            "akurasi_arah": float(wf["Proporsi_naik"].mean()),
        },
    }

    # Tambahkan status per fold agar frontend tidak perlu menebak.
    records = wf.to_dict(orient="records")

    for row in records:
        row["model_lebih_baik"] = (
            row["B_dengan_cpi_MAE"] < row["Baseline_MAE"]
        )

        row["model_tanpa_cpi_lebih_baik"] = (
            row["A_tanpa_cpi_MAE"] < row["Baseline_MAE"]
        )

    metrics = {
        "run_tanggal": dt.date.today().isoformat(),
        "data_awal": str(prices["date"].min().date()),
        "data_akhir": str(prices["date"].max().date()),
        "periode_uji": (
            f"{records[0]['periode_uji'].split(' s.d. ')[0]}"
            f" s.d. {records[-1]['periode_uji'].split(' s.d. ')[-1]}"
            if records else None
        ),
        "baris_valid": int(len(data)),
        "horizon_hari": HORIZON,
        "jumlah_fold": N_FOLDS,
        "ukuran_test_per_fold": TEST_SIZE,
        "walk_forward": summary,
        "per_periode": records,
        "uji_21_hari": u21.to_dict(orient="records"),
        "uji_21_hari_rata2": {
            col: float(u21[col].mean())
            for col in u21.columns
            if col.startswith(("MAE", "DA", "Proporsi"))
        },
    }

    METRICS_PATH.write_text(
        json.dumps(metrics, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    # Simpan prediksi fold terbaru (periode uji termuda) untuk grafik.
    # ``walk_forward`` memberi nomor fold 1..N_FOLDS, fold terbesar =
    # periode uji paling baru.
    last = store["B_dengan_cpi"]
    last = last[last["fold"] == int(wf["fold"].max())][
        ["date", "close", "pred_close", "act_close"]
    ].copy()

    last["baseline"] = last["close"]

    last.rename(
        columns={
            "pred_close": "predicted",
            "act_close": "actual",
        },
        inplace=True,
    )

    last.to_csv(FORECAST_PATH, index=False)

    return metrics
