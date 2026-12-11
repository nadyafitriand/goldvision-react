# Image backend GoldVision.
#
# Build (dari folder backend/):
#   docker build -t goldvision-api .
# Run:
#   docker run -p 8000:8000 goldvision-api
#
# Image sengaja TIDAK memuat torch/transformers (FinBERT). Backend tetap
# berfungsi penuh: arsip sentimen sudah berlabel di artifacts/news_sentiment.csv,
# dan berita baru akan diberi sentimen "belum dinilai".
#
# Kalau FinBERT mau dinyalakan, tambahkan baris ini di bawah pip install:
#   RUN pip install --no-cache-dir -r requirements-ml.txt
# Perlu RAM minimal 2 GB, dan model pertama kali akan diunduh dari
# HuggingFace (sekitar 836 MB) saat request pertama.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Layer install library di terpisah supaya cache Docker tetap kena
# walau source code berubah.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Source aplikasi + data + model artifact.
COPY . .

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
