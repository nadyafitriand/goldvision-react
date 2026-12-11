from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from config import PROYEKSI_MAX_BULAN, PROYEKSI_MIN_BULAN
from forecast_service import get_forecast_page
from live_service import compute_live
from news_store import get_news, get_sentiment, refresh_news
from projection_service import get_projection
from sentiment_status import get_sentiment_status
from services import dashboard_service as svc

app = FastAPI(title="GoldVision API", version="3.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/dashboard")
def dashboard():
    return svc.get_dashboard()


@app.get("/api/price-history")
def price_history(days: int = Query(365, ge=10, le=6000)):
    return svc.get_price_history(days)


@app.get("/api/live")
def live():
    return compute_live()


@app.get("/api/forecast")
def forecast():
    """Halaman validasi model. Dipakai hanya oleh halaman Validasi Model."""
    return get_forecast_page()


@app.get("/api/proyeksi")
def proyeksi(bulan: int = Query(PROYEKSI_MIN_BULAN,
                                ge=PROYEKSI_MIN_BULAN,
                                le=PROYEKSI_MAX_BULAN)):
    """Perkiraan horizon 1-12 bulan untuk halaman Dashboard."""
    return get_projection(bulan)


@app.get("/api/sentiment")
def sentiment():
    return get_sentiment()


@app.get("/api/sentiment-status")
def sentiment_status():
    return get_sentiment_status()


@app.get("/api/news")
def news(q: str = "", category: str = "", sentiment: str = "",
         origin: str = "all", date_from: str = "", date_to: str = "",
         month: str = "", order: str = "desc",
         limit: int = 200, offset: int = 0):
    payload = get_news(
        q=q, category=category, sentiment=sentiment, origin=origin,
        date_from=date_from, date_to=date_to, month=month, order=order,
        limit=limit,
    )
    if offset and payload.get("data_status") == "ready":
        # Offset sederhana agar user dapat menelusuri arsip lama.
        all_items = payload["items"]
        payload["items"] = all_items[offset:offset + limit]
    return payload


@app.get("/api/news/refresh")
def news_refresh():
    return refresh_news(force=True)