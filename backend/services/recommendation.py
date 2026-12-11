"""Aturan keputusan BUY, HOLD, dan SELL (berbasis aturan, bukan model ML)."""
from config import HORIZON, SENT_SHARE, THRESH

DISCLAIMER = "Indikasi berbasis aturan penelitian, bukan jaminan keuntungan atau nasihat investasi."


def decide(r_pct, neg_share=None, pos_share=None, th=THRESH):
    """r_pct: prediksi perubahan harga dalam persen. Penyaringan sentimen opsional."""
    has_neg = neg_share is not None and neg_share == neg_share  # bukan NaN
    has_pos = pos_share is not None and pos_share == pos_share
    if r_pct >= th:
        if has_neg and neg_share >= SENT_SHARE:
            return "HOLD", "BUY ditahan karena proporsi berita negatif 30 hari mencapai 50%."
        return "BUY", None
    if r_pct <= -th:
        if has_pos and pos_share >= SENT_SHARE:
            return "HOLD", "SELL ditahan karena proporsi berita positif 30 hari mencapai 50%."
        return "SELL", None
    return "HOLD", None


def _window_sentence(window):
    """Kalimat status sentimen 30 hari sebelum tanggal acuan."""
    if not window or not window.get("total"):
        return (
            "Sentimen 30 hari sebelum tanggal acuan: tidak ada berita "
            "berlabel sentimen, jadi penahan sinyal tidak aktif."
        )

    percent = window.get("percent", {})
    counts = window.get("counts", {})
    return (
        f"Sentimen 30 hari sebelum tanggal acuan ({window.get('mulai')} s.d. "
        f"{window.get('selesai')}): {window['total']} berita "
        f"(positif {percent.get('positive', 0):.1f}% / "
        f"netral {percent.get('neutral', 0):.1f}% / "
        f"negatif {percent.get('negative', 0):.1f}%)."
    )


def build_recommendation(r_pct, neg_share=None, pos_share=None, window=None):
    signal, note = decide(r_pct, neg_share, pos_share)
    reasons = [
        f"Perkiraan perubahan harga {HORIZON} hari perdagangan {r_pct:+.2f}% "
        f"dibandingkan ambang ±{THRESH:.0f}% memberi sinyal dasar {signal}."
    ]
    reasons.append(_window_sentence(window))
    if note:
        reasons.append(note)
    return {"signal": signal, "reasons": reasons, "rule_based": True,
            "rules": {"buy_threshold_pct": THRESH, "sell_threshold_pct": -THRESH,
                      "sentiment_share": SENT_SHARE},
            "sentiment_window": window,
            "disclaimer": DISCLAIMER}
