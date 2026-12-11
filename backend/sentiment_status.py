"""Status sentimen 30 hari terakhir dan pengaruhnya terhadap sinyal keputusan."""
import pandas as pd

from config import SENT_WINDOW
from live_service import compute_live
from services.dashboard_service import sentiment_window
from services.recommendation import decide


def get_sentiment_status():
    live = compute_live()
    if live.get("status") != "ok":
        return {"status": "error", "message": live.get("message", "Data prediksi belum tersedia.")}

    # Jendela sentimen relatif terhadap tanggal acuan (penutupan terakhir),
    # bukan relatif terhadap hari ini.
    as_of = live.get("tanggal_penutupan")
    window = sentiment_window(as_of)

    n = int(window["total"])
    percent = window.get("percent", {})

    neg = percent.get("negative", 0) / 100 if n else None
    pos = percent.get("positive", 0) / 100 if n else None

    r = float(live["perkiraan_persen"])
    raw, _ = decide(r)
    final, note = decide(r, neg, pos)

    if final != raw:
        effect = note
    elif n == 0:
        effect = (
            "Tidak ada berita berlabel sentimen pada jendela 30 hari "
            "sebelum tanggal acuan, sehingga sentimen tidak ikut menentukan sinyal."
        )
    else:
        effect = f"Sentimen belum mengubah sinyal. Sinyal tetap {final}."

    return {
        "status": "ok",
        "tanggal": as_of,
        "jendela_hari": SENT_WINDOW,
        "jumlah_berita": n,
        "proporsi": None if n == 0 else percent,
        "prediksi_persen": round(r, 2),
        "sinyal_mentah": raw,
        "sinyal_akhir": final,
        "pengaruh": effect,
        "catatan": [
            "Sentimen dipakai sebagai penahan sinyal, bukan sebagai prediktor harga utama.",
            "Pada uji sebelumnya, menambahkan skor sentimen sebagai fitur belum menurunkan kesalahan prediksi.",
            "Berita berasal dari arsip dan berita terbaru dari Google News.",
        ],
    }
