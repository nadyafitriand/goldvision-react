@echo off
cd /d %~dp0
if not exist .venv\Scripts\activate.bat (
  echo Venv belum ada. Jalankan: python -m venv .venv lalu pip install -r requirements.txt
  pause
  exit /b 1
)
call .venv\Scripts\activate.bat
python -m uvicorn main:app --host 127.0.0.1 --port 8000
pause
