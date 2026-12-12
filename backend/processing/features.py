"""Pemuatan data harga dan CPI, serta pembentukan fitur dan target."""
import pandas as pd

from config import CPI_PATH, HORIZON, PRICE_PATH

BASE = ["return_1d", "return_3d", "return_5d", "return_10d", "return_21d",
        "return_lag_1", "return_lag_2", "return_lag_5",
        "ma_ratio_5", "ma_ratio_10", "ma_ratio_21", "ma_ratio_50",
        "volatility_10d", "volatility_21d"]
FEAT = BASE + ["cpi_yoy_pct"]


def load_prices(path=PRICE_PATH):
    if str(path).lower().endswith((".xlsx", ".xls")):
        df = pd.read_excel(path, engine="openpyxl")
    else:
        df = pd.read_csv(path)
    df.columns = [str(c).strip().lower() for c in df.columns]
    if "date" not in df or "close" not in df:
        raise ValueError(f"Kolom 'date' dan 'close' wajib ada. Kolom tersedia: {list(df.columns)}")
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    for c in ["open", "high", "low", "close", "volume"]:
        if c in df:
            df[c] = pd.to_numeric(df[c], errors="coerce")
    for c in ["open", "high", "low"]:
        if c not in df:
            df[c] = df["close"]
    if "volume" not in df:
        df["volume"] = 0
    df = df.dropna(subset=["date", "close"])
    df = df[df["close"] > 0].drop_duplicates("date").sort_values("date").reset_index(drop=True)
    return df[["date", "open", "high", "low", "close", "volume"]]


def load_cpi(path=CPI_PATH):
    raw = pd.read_csv(path)
    raw.columns = [str(c).strip().lower() for c in raw.columns]
    dcol = "observation_date" if "observation_date" in raw.columns else "date"
    t = pd.DataFrame({"period": pd.to_datetime(raw[dcol]),
                      "cpi": pd.to_numeric(raw["cpiaucsl"], errors="coerce")}).dropna()
    t = t.sort_values("period").reset_index(drop=True)
    t["cpi_yoy_pct"] = (t["cpi"] / t["cpi"].shift(12) - 1) * 100
    # Tanggal rilis estimasi: tanggal 20 bulan berikutnya (lihat Bab 3.3.3)
    t["release_date"] = t["period"] + pd.DateOffset(months=1) + pd.Timedelta(days=19)
    t = t[t["period"] >= "2021-01-01"].dropna(subset=["cpi_yoy_pct"])
    return t[["release_date", "period", "cpi", "cpi_yoy_pct"]].sort_values("release_date").reset_index(drop=True)


def add_price_features(df):
    d = df.copy()
    c = d["close"]
    r = c.pct_change()
    d["return_1d"] = r
    d["return_3d"] = c.pct_change(3)
    d["return_5d"] = c.pct_change(5)
    d["return_10d"] = c.pct_change(10)
    d["return_21d"] = c.pct_change(21)
    d["return_lag_1"] = r.shift(1)
    d["return_lag_2"] = r.shift(2)
    d["return_lag_5"] = r.shift(5)
    for w in [5, 10, 21, 50]:
        d[f"ma_ratio_{w}"] = c / c.rolling(w).mean() - 1
    d["volatility_10d"] = r.rolling(10).std()
    d["volatility_21d"] = r.rolling(21).std()
    d["target_close"] = c.shift(-HORIZON)
    d["target_return"] = d["target_close"] / c - 1
    return d


def build_frame(prices, cpi):
    """Gabungkan fitur harga dengan CPI yang sudah dirilis (merge_asof mundur)."""
    feat = add_price_features(prices)
    cpi_r = cpi[["release_date", "cpi_yoy_pct"]].sort_values("release_date")
    out = pd.merge_asof(feat.sort_values("date"), cpi_r, left_on="date",
                        right_on="release_date", direction="backward")
    return out.reset_index(drop=True)

# Batasi data harga sampai tanggal acuan (ANCHOR_DATE kalau mode laporan,
# baris terakhir CSV kalau mode live via env var GV_LIVE=1).
_load_prices_full = load_prices

def load_prices(path=PRICE_PATH):
    from config import get_anchor_date
    df = _load_prices_full(path)
    return df[df["date"] <= pd.Timestamp(get_anchor_date())].reset_index(drop=True)
