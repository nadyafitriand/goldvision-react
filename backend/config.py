import os
from datetime import date
from pathlib import Path

import pandas as pd

BASE_DIR = Path(__file__).resolve().parent

DATA_DIR = BASE_DIR / "data"
ARTIFACT_DIR = BASE_DIR / "artifacts"

# Tanggal acuan untuk reproducibility laporan/skripsi. JANGAN diubah
# kecuali lu paham efeknya ke walk-forward validation di model.py.
ANCHOR_DATE = "2026-11-06"

# Saat LIVE_MODE aktif (default), get_anchor_date() otomatis mengembalikan
# tanggal baris terakhir CSV (atau hari ini kalau CSV kosong).
# Untuk membekukan ke tanggal laporan (ANCHOR_DATE), set env var GV_LIVE=0.
LIVE_MODE = os.getenv("GV_LIVE", "1") == "1"

PRICE_PATH = DATA_DIR / "gold_historical_data.csv"


def get_anchor_date() -> str:
    """Tanggal cutoff dataset. Laporan (GV_LIVE=0): ANCHOR_DATE. Live: row terakhir CSV."""
    if not LIVE_MODE:
        return ANCHOR_DATE
    try:
        df = pd.read_csv(PRICE_PATH)
        df.columns = [str(c).strip().lower() for c in df.columns]
        last = pd.to_datetime(df["date"], errors="coerce").max()
        if pd.isna(last):
            raise ValueError("Kolom date kosong")
        return last.strftime("%Y-%m-%d")
    except Exception:
        return date.today().isoformat()


NEWS_PATH = DATA_DIR / "berita_ekonomi.csv"
CPI_PATH = DATA_DIR / "cpi_raw.csv"
# Arsip berita ekonomi dengan label sentimen (sampai Oktober 2026).
NEWS_RAW_PATH = DATA_DIR / "news_sentiment_raw.csv"
# Berita real-time dari Google News (diperbarui berkala).
NEWS_LIVE_PATH = DATA_DIR / "news_live.csv"

SENTIMENT_PATH = ARTIFACT_DIR / "news_sentiment.csv"
MODEL_PATH = ARTIFACT_DIR / "xgboost_gold.json"
METRICS_PATH = ARTIFACT_DIR / "metrics.json"
FORECAST_PATH = ARTIFACT_DIR / "forecast_test.csv"

HORIZON = 21
THRESH = 2.0
SENT_WINDOW = 30
SENT_SHARE = 0.5

N_FOLDS = 4
TEST_SIZE = 126
EMBARGO = 21

# Horizon proyeksi yang bisa dipilih di Dashboard (1-12 bulan).
PROYEKSI_MIN_BULAN = 1
PROYEKSI_MAX_BULAN = 12

UJI_CUTOFFS = [
    "2025-03-03",
    "2025-04-01",
    "2025-05-01",
    "2025-06-02",
    "2025-07-01",
    "2025-08-01",
    "2025-09-01",
    "2025-10-01"
]
