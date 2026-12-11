from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

DATA_DIR = BASE_DIR / "data"
ARTIFACT_DIR = BASE_DIR / "artifacts"
ANCHOR_DATE = "2026-11-06"

PRICE_PATH = DATA_DIR / "gold_historical_data.csv"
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
# Tanggal acuan sesuai laporan: data dan keputusan berhenti di tanggal ini
ANCHOR_DATE = "2026-11-06"
