"""Berita ekonomi AS: arsip (CSV) ditambah berita baru dari Google News RSS.

- Arsip: artifacts/news_sentiment.csv (hasil FinBERT, sampai 30 Desember 2025).
- Berita baru: Google News RSS, gratis dan tanpa kunci API, diperbarui tiap 10 menit.
- Klasifikasi FinBERT untuk berita baru dijalankan jika library transformers + torch terpasang.
  Jika tidak, berita baru tetap tampil dengan sentimen "belum dinilai".
"""
import datetime as dt
import re
import threading
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

import pandas as pd
import requests

from config import DATA_DIR, NEWS_LIVE_PATH
from services.dashboard_service import load_sentiment, sentiment_window

LIVE_PATH = NEWS_LIVE_PATH
NEWS_TTL = 600
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36"}
QUERIES = [
    ("Federal Reserve interest rates", "fed"),
    ("US inflation CPI", "cpi"),
    ("jobs report nonfarm payrolls", "jobs"),
    ("gold price", "gold"),
]
COLS = ["date", "title", "source", "url", "category", "sentiment",
        "confidence", "p_positive", "p_neutral", "p_negative", "fetched_at"]

_lock = threading.Lock()
_state = {"ts": 0.0, "running": False, "last": {}, "finbert": "belum dicoba"}
_clf = {"obj": None, "err": None}


def _classifier():
    if _clf["obj"] is not None or _clf["err"] is not None:
        return _clf["obj"]
    try:
        from transformers import pipeline
        _clf["obj"] = pipeline("text-classification", model="ProsusAI/finbert", top_k=None)
        _state["finbert"] = "aktif"
    except Exception as exc:
        _clf["err"] = str(exc)
        _state["finbert"] = f"tidak aktif: {exc.__class__.__name__}. Jalankan: pip install transformers torch"
    return _clf["obj"]


def _fetch_query(query, category):
    r = requests.get("https://news.google.com/rss/search",
                     params={"q": f"{query} when:2d", "hl": "en-US", "gl": "US", "ceid": "US:en"},
                     headers=HEADERS, timeout=15)
    r.raise_for_status()
    rows = []
    for item in ET.fromstring(r.content).iter("item"):
        title = (item.findtext("title") or "").strip()
        src_el = item.find("source")
        source = (src_el.text or "").strip() if src_el is not None else ""
        if source and title.endswith(" - " + source):
            title = title[: -len(source) - 3]
        pub = item.findtext("pubDate")
        if not title or not pub:
            continue
        rows.append({"date": parsedate_to_datetime(pub).date(), "title": title, "source": source,
                     "url": (item.findtext("link") or "#").strip(), "category": category})
    return rows


def _load_live():
    if LIVE_PATH.exists():
        return pd.read_csv(LIVE_PATH, parse_dates=["date"])
    return pd.DataFrame(columns=COLS)


def _key(t, d):
    return (re.sub(r"\W+", " ", str(t).lower()).strip(), str(pd.Timestamp(d).date()))


def _classify(rows):
    clf = _classifier()
    if clf is None or not rows:
        for r in rows:
            r.update({"sentiment": None, "confidence": None, "p_positive": None,
                      "p_neutral": None, "p_negative": None})
        return rows
    raw = clf([r["title"] for r in rows], batch_size=16, truncation=True, max_length=512)
    for r, scores in zip(rows, raw):
        probs = {s["label"].lower(): float(s["score"]) for s in scores}
        lab = max(probs, key=probs.get)
        r.update({"sentiment": lab, "confidence": probs[lab],
                  "p_positive": probs.get("positive", 0.0), "p_neutral": probs.get("neutral", 0.0),
                  "p_negative": probs.get("negative", 0.0)})
    return rows


def archive_keys():
    s = load_sentiment()
    if s is None:
        return set()
    return {_key(t, d) for t, d in zip(s["title"], s["date"])}


def refresh_news(force=False):
    """Ambil berita baru. Mengembalikan ringkasan. Aman dipanggil berulang."""
    with _lock:
        if _state["running"]:
            return _state["last"]
        if not force and dt.datetime.now().timestamp() - _state["ts"] < NEWS_TTL:
            return _state["last"]
        _state["running"] = True
    errors, fresh = [], []
    try:
        for q, cat in QUERIES:
            try:
                fresh += _fetch_query(q, cat)
            except Exception as exc:
                errors.append(f"{q}: {exc}")
        live = _load_live()
        known = {_key(t, d) for t, d in zip(live["title"], live["date"])} if len(live) else set()
        known |= archive_keys()
        new, seen = [], set()
        for r in fresh:
            k = _key(r["title"], r["date"])
            if k in known or k in seen:
                continue
            seen.add(k)
            new.append(r)
        new = _classify(new)
        now = dt.datetime.now().isoformat(timespec="seconds")
        for r in new:
            r["fetched_at"] = now
        if new:
            live = pd.concat([live, pd.DataFrame(new)], ignore_index=True)
            live.to_csv(LIVE_PATH, index=False)
            pending = classify_pending()
        summary = {"status": "ok", "diambil": len(fresh), "baru": len(new), "errors": errors,
                   "finbert": _state["finbert"], "updated_at": now}
        with _lock:
            _state["ts"] = dt.datetime.now().timestamp()
            _state["last"] = summary
        return summary
    finally:
        with _lock:
            _state["running"] = False


def refresh_in_background():
    if dt.datetime.now().timestamp() - _state["ts"] >= NEWS_TTL and not _state["running"]:
        threading.Thread(target=refresh_news, daemon=True).start()


def _combined():
    arch = load_sentiment()
    arch = arch.copy() if arch is not None else pd.DataFrame(columns=COLS)
    arch["origin"] = "arsip"
    live = _load_live()
    live["origin"] = "live"
    cols = ["date", "title", "source", "url", "category", "sentiment", "confidence",
            "p_positive", "p_neutral", "p_negative", "origin"]
    df = pd.concat([arch.reindex(columns=cols), live.reindex(columns=cols)], ignore_index=True)
    df["date"] = pd.to_datetime(df["date"], errors="coerce")
    df["source"] = df["source"].fillna("").astype(str)
    df["url"] = df["url"].fillna("#").astype(str)
    df["category"] = df["category"].fillna("").astype(str)
    df["sentiment"] = df["sentiment"].fillna("unclassified").astype(str).str.lower()
    df = df.dropna(subset=["date"]).drop_duplicates(subset=["title", "date"])
    return df.sort_values("date", ascending=False).reset_index(drop=True)


def get_news(q="", category="", sentiment="", origin="all",
             date_from="", date_to="", month="", order="desc", limit=300):
    """Ambil daftar berita dengan filter tambahan.

    - ``origin``: ``all`` | ``live`` | ``archive``
    - ``order``: ``desc`` (terbaru) | ``asc`` (terlama)
    - ``date_from``/``date_to``: rentang tanggal ISO (YYYY-MM-DD)
    - ``month``: filter bulan tunggal (YYYY-MM)
    """
    refresh_in_background()
    all_df = _combined()
    df = all_df
    if q:
        m = df["title"].str.contains(q, case=False, na=False) | df["source"].str.contains(q, case=False, na=False)
        df = df[m]
    if category:
        df = df[df["category"].str.lower() == category.lower()]
    if sentiment:
        df = df[df["sentiment"] == sentiment.lower()]
    # Nilai ``origin`` di dataset adalah ``arsip`` atau ``live``.
    origin_map = {"live": "live", "archive": "arsip"}
    if origin in origin_map:
        df = df[df["origin"] == origin_map[origin]]
    if month:
        msk = df["date"].dt.strftime("%Y-%m") == month
        df = df[msk]
    if date_from:
        msk = df["date"] >= pd.Timestamp(date_from)
        df = df[msk]
    if date_to:
        msk = df["date"] <= pd.Timestamp(date_to)
        df = df[msk]

    ascending = str(order).lower() == "asc"
    df = df.sort_values("date", ascending=ascending).reset_index(drop=True)

    # Simpan total sebelum slicing agar frontend bisa menampilkan
    # jumlah hasil ke user.
    total_matches = int(len(df))

    items = df.head(limit).copy()
    items["date"] = items["date"].dt.strftime("%Y-%m-%d")
    items["confidence"] = items["confidence"].fillna(0)
    recs = items[["date", "title", "source", "url", "category", "sentiment",
                  "confidence", "origin"]].to_dict(orient="records")
    live_n = int((all_df["origin"] == "live").sum())
    return {"data_status": "ready",
            "categories": sorted(c for c in all_df["category"].unique() if c),
            "items": recs,
            "total_matches": total_matches,
            "applied_order": "asc" if ascending else "desc",
            "applied_origin": origin,
            "live_count": live_n, "archive_count": int(len(all_df) - live_n),
            "last_refresh": _state["last"].get("updated_at"), "finbert": _state["finbert"],
            "refresh": _state["last"]}


def get_sentiment():
    df = _combined()
    cls = df[df["sentiment"].isin(["positive", "neutral", "negative"])]
    if cls.empty:
        return {"data_status": "not_ready", "message": "Belum ada berita yang sudah dinilai FinBERT."}
    total = len(cls)
    counts = cls["sentiment"].value_counts()
    dist = {k: int(counts.get(k, 0)) for k in ["positive", "neutral", "negative"]}
    pct = {k: round(v / total * 100, 2) for k, v in dist.items()}
    daily = (cls.assign(day=cls["date"].dt.strftime("%Y-%m-%d"))
             .groupby(["day", "sentiment"]).size().unstack(fill_value=0).sort_index())
    for k in ["positive", "neutral", "negative"]:
        if k not in daily:
            daily[k] = 0
    trend = [{"date": d, **{k: int(r[k]) for k in ["positive", "neutral", "negative"]}} for d, r in daily.iterrows()]
    # Jendela 30 hari yang dipakai penahan sinyal, relatif terhadap
    # tanggal acuan (penutupan terakhir).
    window = sentiment_window(_anchor_date())
    return {"data_status": "ready",
            "summary": {"total": total, "counts": dist, "percent": pct},
            "window_30_hari": window,
            "periode": f"{cls['date'].min().date()} s.d. {cls['date'].max().date()}",
            "unclassified": int((df["sentiment"] == "unclassified").sum()),
            "live_count": int((cls["origin"] == "live").sum()),
            "finbert": _state["finbert"],
            "trend": trend,}


def _anchor_date():
    """Tanggal acuan aplikasi: tanggal penutupan terakhir yang dipakai model."""
    try:
        from live_service import compute_live
        live = compute_live()
        if live.get("status") == "ok" and live.get("tanggal_penutupan"):
            return live["tanggal_penutupan"]
    except Exception:
        pass

    from config import get_anchor_date
    return get_anchor_date()

            

def classify_pending():
    """Nilai ulang berita yang tersimpan tanpa sentimen (misalnya saat FinBERT belum aktif)."""
    df = _load_live()
    if df.empty or "sentiment" not in df:
        return 0
    idx = df.index[df["sentiment"].isna()]
    if len(idx) == 0:
        return 0
    rows = _classify([{"title": df.at[i, "title"]} for i in idx])
    if rows and rows[0].get("sentiment") is None:
        return 0
    for i, r in zip(idx, rows):
        for k in ["sentiment", "confidence", "p_positive", "p_neutral", "p_negative"]:
            df.at[i, k] = r[k]
    df.to_csv(LIVE_PATH, index=False)
    return int(len(idx))