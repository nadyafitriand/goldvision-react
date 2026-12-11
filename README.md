# GoldVision — React + Vite + Tailwind

Frontend GoldVision yang dibangun ulang menggunakan **React**, **Vite**, **Tailwind CSS v4**, **React Router**, dan **Chart.js** dengan plugin zoom. Ini bukan lagi kumpulan halaman Blade/HTML yang diberi CSS tambahan.

## Fitur

- Beranda publik di `/` tanpa login atau registrasi.
- Dashboard di `/dashboard`.
- Validasi model di `/validasi`.
- Analisis sentimen di `/sentimen`.
- Economic News di `/news` dengan pencarian, filter sentimen, filter kategori, dan pagination.
- Grafik harga, validasi, dan sentimen dengan filter 1 bulan / 3 bulan / 6 bulan / 1 tahun / semua data.
- Zoom dengan tombol, scroll di area grafik, pinch pada layar sentuh, dan drag area menggunakan `Shift`.
- Geser area grafik dengan `Ctrl + drag`.
- Pengaturan skala sumbu Y: otomatis, mulai dari nol, dan batas manual.
- Grafik tidak memakai animasi looping. Halaman analisis dimuat secara lazy agar perpindahan halaman lebih ringan.
- Data tidak dibuat-buat. Jika backend tidak tersambung, halaman menampilkan status atau empty state.

## Kebutuhan

- Node.js 20.19+ (disarankan Node 22).
- Backend FastAPI GoldVision.
- Backend Laravel GoldVision bila masih dipakai sebagai proxy data harga/grafik.

## Instalasi lokal

1. Ekstrak folder `GoldVision_React_Framework`.
2. Buka folder tersebut di VS Code.
3. Buka terminal VS Code dan jalankan:

```bash
npm install
```

4. Salin `.env.example` menjadi `.env` (konfigurasi default sudah menggunakan proxy Vite).
5. Pastikan backend berjalan:
   - FastAPI ML: `http://127.0.0.1:8000`
   - Laravel: `http://127.0.0.1:8080`
6. Jalankan frontend:

```bash
npm run dev
```

7. Buka alamat yang ditampilkan Vite, biasanya `http://localhost:5173`.

## Konfigurasi koneksi backend

File `vite.config.js` berisi proxy development:

| Prefix frontend | Backend tujuan | Fungsi |
|---|---|---|
| `/ml` | `http://127.0.0.1:8000` | FastAPI / model ML |
| `/laravel` | `http://127.0.0.1:8080` | Laravel / proxy data |

Jika port backend berbeda, ubah bagian `server.proxy` di `vite.config.js`.

Frontend mencoba endpoint berikut:

| Data | Endpoint yang dicoba |
|---|---|
| Ringkasan dashboard | FastAPI `/dashboard`, lalu `/api/dashboard` |
| Harga live | FastAPI `/live`, `/api/live`, lalu Laravel `/api/live` |
| Riwayat harga | Laravel `/data/price-history?days=1825`, lalu FastAPI `/api/price-history` |
| Forecast & validasi | FastAPI `/api/forecast`, lalu `/forecast`, lalu Laravel `/data/forecast` |
| Sentimen | FastAPI `/api/sentiment`, lalu `/sentiment`, lalu Laravel `/data/sentiment` |
| Berita | FastAPI `/api/news`, lalu `/news` |

Format JSON yang diutamakan mengikuti respons backend GoldVision yang sudah dipakai oleh aplikasi lama, misalnya `price`, `prediction`, `recommendation`, `macro`, `ringkasan`, `per_periode`, `grafik`, `summary`, `trend`, dan `items`.

**Catatan:** ZIP awal hanya berisi overlay Laravel dan tidak menyertakan service `MlClient`, controller dashboard/live lengkap, atau backend FastAPI. Karena itu, source React ini menyediakan koneksi ke endpoint yang disebutkan, tetapi pengujian integrasi akhir harus dilakukan di komputer yang menjalankan backend asli. Jika struktur JSON dari backend berbeda, penyesuaian dilakukan di `src/lib/api.js`, bukan mengubah model XGBoost atau FinBERT.

## Build untuk deployment

```bash
npm run build
```

Hasil production ada di folder `dist/`. Untuk deployment lintas domain, isi `VITE_LARAVEL_API_BASE` dan `VITE_ML_API_BASE` di `.env` dengan URL API masing-masing dan aktifkan CORS di backend. Proxy pada `vite.config.js` hanya digunakan untuk development.

### Environment variables saat build

| Variable | Contoh | Fungsi |
|---|---|---|
| `VITE_ML_API_BASE` | `https://api.domain-lu.com` | URL absolut backend FastAPI. Dikunci saat build, bukan saat runtime |
| `VITE_STATIC_API_BASE` | `/static-api` | Folder snapshot JSON (di-override oleh `requestStatic`) |

Tanpa env var, frontend otomatis jatuh ke snapshot statis di `/static-api/` — lihat "Mode tanpa backend" di bawah.

### Mode tanpa backend (100% statis)

```bash
cd backend && python export_static.py
cd ..       && npm run build
```

Snapshot ditulis ke `public/static-api/` lalu di-copy Vite ke `dist/static-api/`. `src/lib/api.js` membaca snapshot itu bila backend tidak bisa dihubungi. Cocok untuk Cloudflare Pages, Netlify, atau Vercel static hosting tanpa Python.

## Deployment

### Opsi 1 — Vercel + Railway (disarankan)

- **Frontend** → `vercel.json` sudah disiapkan. Set `VITE_ML_API_BASE=https://<railway-app>.up.railway.app` di project Vercel.
- **Backend** → `backend/railway.json` + `backend/Dockerfile`. Service root = `backend/`. Health check = `/api/health`. Port = `$PORT`.
- Biaya: Vercel gratis + Railway Free tier (kredit $5/bulan, sleep setelah 5–10 menit idle).

### Opsi 2 — Hetzner / DigitalOcean VPS

- Hetzner CX22 ≈ €4,5/bulan (2 vCPU, 4 GB RAM) atau DigitalOcean $6/bulan.
- `nginx` serve `dist/` + reverse proxy `/api` ke uvicorn di `127.0.0.1:8000`.
- FinBERT aktif aman di 2–4 GB RAM. Model di-cache permanen di disk, tidak di-download tiap restart.

### Opsi 3 — Cloudflare Pages / Netlify static

- Hanya jalankan `python export_static.py` lalu push `dist/`.
- Biaya: $0. Data beku sampai snapshot di-regenerasi (data live news & harga tidak update otomatis).

## Struktur source

```text
src/
├── components/       # Metric, panel, chart, status, empty state
├── hooks/            # Hook pengambilan data API
├── layouts/          # Sidebar, topbar, navigasi aplikasi
├── lib/              # API client, normalisasi JSON, konfigurasi Chart.js
├── pages/            # Home, Dashboard, Validation, Sentiment, News
├── App.jsx
├── index.css
└── main.jsx
```

## Struktur source

```text
src/
├── components/       # Metric, panel, chart, status, empty state
├── hooks/            # Hook pengambilan data API
├── layouts/          # Sidebar, topbar, navigasi aplikasi
├── lib/              # API client, normalisasi JSON, konfigurasi Chart.js
├── pages/            # Home, Dashboard, Validation, Sentiment, News
├── App.jsx
├── index.css
└── main.jsx
```
