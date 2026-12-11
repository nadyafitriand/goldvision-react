"""Membuat snapshot JSON ke ../public/static-api untuk hosting tanpa backend.

Jalankan dari folder backend/:

    python export_static.py

Folder ``public/static-api`` otomatis ikut ke-copy ke ``dist/`` saat build,
jadi hasilnya bisa langsung di-host di CDN mana pun (Cloudflare Pages,
Netlify, Vercel) tanpa service Python.

Frontend memakai snapshot ini sebagai fallback kalau backend tidak bisa
dihubungi. Lihat ``src/lib/api.js``.

Snapshot bersifat frozen: untuk memperbaruinya, jalankan ulang script ini
lalu build ulang frontend.
"""
import json
from pathlib import Path

from forecast_service import get_forecast_page
from live_service import compute_live
from news_store import get_news, get_sentiment
from projection_service import get_projection
from sentiment_status import get_sentiment_status
from services import dashboard_service as svc

OUT = Path(__file__).resolve().parent.parent / "public" / "static-api"

# Ambil seluruh berita supaya filter dan pagination di frontend bekerja
# penuh. Snapshot ini yang dibaca browser, bukan query server.
NEWS_LIMIT = 5000

# Rentang hari untuk grafik harga, sama dengan yang diminta Dashboard.
PRICE_HISTORY_DAYS = 1825


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    files = {
        "health.json": {"status": "ok"},
        "dashboard.json": svc.get_dashboard(),
        "price-history.json": svc.get_price_history(PRICE_HISTORY_DAYS),
        "forecast.json": get_forecast_page(),
        "sentiment.json": get_sentiment(),
        "sentiment-status.json": get_sentiment_status(),
        "news.json": get_news(limit=NEWS_LIMIT),
        "live.json": compute_live(),
    }

    # Horizon proyeksi 1-12 bulan. Dashboard bisa memilih horizon,
    # jadi satu file per nilai bulan.
    for bulan in range(1, 13):
        files[f"proyeksi-{bulan}.json"] = get_projection(bulan)

    for name, data in files.items():
        if isinstance(data, dict):
            data["static"] = True
        (OUT / name).write_text(
            json.dumps(data, ensure_ascii=False, indent=2, default=str),
            encoding="utf-8",
        )
        print("tulis", name)


if __name__ == "__main__":
    main()
