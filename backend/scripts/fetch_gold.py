"""Ambil harga emas terbaru dari Yahoo Finance lalu append ke CSV.

Dipakai GitHub Actions tiap tanggal 1 untuk auto-update ``gold_historical_data.csv``
tanpa ngerusak data lama. Setelah append, ``export_static.py`` di-generate ulang
supaya snapshot ``public/static-api/`` ikut ke-refresh.

Sumber: Yahoo Finance lewat ``yfinance`` (ticker ``GC=F``). Format kolom sengaja
disamakan dengan CSV yang sudah ada: Date, Adj Close, Close, High, Low, Open,
Volume. Kolom ``Adj Close`` di Yahoo sama dengan ``Close`` untuk futures.

Jalankan lokal:
    python scripts/fetch_gold.py
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
import yfinance as yf

BACKEND_DIR = Path(__file__).resolve().parent.parent
CSV_PATH = BACKEND_DIR / "data" / "gold_historical_data.csv"

# Ticker Yahoo Finance untuk Gold Futures continuous contract.
TICKER = "GC=F"
CSV_COLS = ["Date", "Adj Close", "Close", "High", "Low", "Open", "Volume"]


def _normalize(df: pd.DataFrame) -> pd.DataFrame:
    """Pastikan kolom dan urutan sesuai dengan CSV GoldVision."""
    df = df.copy()
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = [str(c[0]).strip() for c in df.columns]
    df = df.reset_index()
    df.columns = [str(c[0] if isinstance(c, tuple) else c).strip() for c in df.columns]

    rename = {
        "index": "Date",
        "date": "Date",
        "datetime": "Date",
        "adj close": "Adj Close",
        "close": "Close",
        "high": "High",
        "low": "Low",
        "open": "Open",
        "volume": "Volume",
    }
    df = df.rename(columns={c: rename.get(c.lower(), c) for c in df.columns})

    if "Adj Close" not in df.columns:
        df["Adj Close"] = df["Close"]

    df = df[CSV_COLS].copy()

    df["Date"] = pd.to_datetime(df["Date"], errors="coerce").dt.strftime("%Y-%m-%d")
    df = df.dropna(subset=["Date", "Close"])
    df = df[pd.to_numeric(df["Close"], errors="coerce") > 0].copy()
    for col in ["Adj Close", "Close", "High", "Low", "Open"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").round(6)
    df["Volume"] = pd.to_numeric(df["Volume"], errors="coerce").fillna(0).astype(int)

    return df.drop_duplicates("Date", keep="last").sort_values("Date").reset_index(drop=True)


def fetch(start: str, end: str | None = None) -> pd.DataFrame:
    """Download ``GC=F`` dari Yahoo Finance dengan rentang ``start`` s.d. ``end``.

    ``end`` bersifat eksklusif di Yahoo, jadi tambahkan 1 hari supaya baris
    terakhir ikut terambil.
    """
    if end is None:
        end = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
    raw = yf.download(
        TICKER,
        start=start,
        end=end,
        interval="1d",
        auto_adjust=False,
        progress=False,
        threads=False,
    )
    if raw is None or raw.empty:
        return pd.DataFrame(columns=CSV_COLS)
    return _normalize(raw)


def _read_existing(path: Path) -> pd.DataFrame:
    existing = pd.read_csv(path)
    rename = {
        "date": "Date",
        "adj close": "Adj Close",
        "close": "Close",
        "high": "High",
        "low": "Low",
        "open": "Open",
        "volume": "Volume",
    }
    existing = existing.rename(
        columns={c: rename.get(str(c).strip().lower(), str(c).strip()) for c in existing.columns}
    )
    if "Adj Close" not in existing.columns and "Close" in existing.columns:
        existing["Adj Close"] = existing["Close"]
    existing["Date"] = pd.to_datetime(existing["Date"], errors="coerce").dt.strftime("%Y-%m-%d")
    existing = existing.dropna(subset=["Date"])
    for c in CSV_COLS:
        if c not in existing.columns:
            existing[c] = 0
    return existing[CSV_COLS].copy()


def append_to_csv(new_rows: pd.DataFrame, path: Path = CSV_PATH) -> int:
    """Append baris baru dan perbarui tanggal tumpang tindih tanpa duplikat."""
    if not path.exists():
        raise FileNotFoundError(f"CSV {path} tidak ditemukan.")

    existing = _read_existing(path)
    existing_keys = set(existing["Date"].tolist())

    before = len(new_rows)
    fresh = new_rows[~new_rows["Date"].isin(existing_keys)].copy()
    added = len(fresh)

    if added == 0:
        print(f"[fetch_gold] Tidak ada baris baru (semua {before} baris sudah ada).")
        return 0

    combined = pd.concat([existing, new_rows], ignore_index=True)
    combined = combined.drop_duplicates("Date", keep="last").sort_values("Date").reset_index(drop=True)
    combined["Volume"] = pd.to_numeric(combined["Volume"], errors="coerce").fillna(0).astype(int)
    combined.to_csv(path, index=False)

    first = fresh["Date"].iloc[0]
    last = fresh["Date"].iloc[-1]
    print(f"[fetch_gold] Menambahkan {added} baris baru: {first} s.d. {last}.")
    return added


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--start",
        default=None,
        help="Tanggal mulai fetch (YYYY-MM-DD). Default: baris terakhir CSV - 5 hari.",
    )
    parser.add_argument(
        "--end",
        default=None,
        help="Tanggal akhir fetch (YYYY-MM-DD). Default: hari ini (UTC).",
    )
    args = parser.parse_args()

    if not CSV_PATH.exists():
        print(f"[fetch_gold] ERROR: {CSV_PATH} tidak ditemukan.", file=sys.stderr)
        return 1

    # Default start: mundur 5 hari dari baris terakhir CSV agar akhir pekan/libur
    # tetap mengembalikan data dan tidak gagal dengan DataFrame kosong.
    if args.start is None:
        existing = _read_existing(CSV_PATH)
        last = pd.to_datetime(existing["Date"], errors="coerce").max()
        if pd.isna(last):
            start = "2021-01-01"
        else:
            start = (last - timedelta(days=5)).strftime("%Y-%m-%d")
    else:
        start = args.start

    print(f"[fetch_gold] Ticker: {TICKER} | Rentang: {start} s.d. {args.end or 'hari ini'}")

    try:
        new_rows = fetch(start=start, end=args.end)
    except Exception as exc:
        print(f"[fetch_gold] ERROR saat fetch Yahoo Finance: {exc}", file=sys.stderr)
        return 2

    if new_rows.empty:
        print("[fetch_gold] Tidak ada data baru dari Yahoo Finance (mungkin hari libur/akhir pekan).")
        return 0

    added = append_to_csv(new_rows)
    if added == 0:
        return 0

    # Cetak ringkasan supaya log Actions mudah dibaca.
    print(f"[fetch_gold] Total baris CSV sekarang: "
          f"{len(pd.read_csv(CSV_PATH))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
