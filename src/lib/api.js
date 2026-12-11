const ML = import.meta.env.VITE_ML_API_BASE || '/ml';

// Cadangan untuk hosting tanpa backend: file JSON hasil export_static.py.
// Disalin ke dist/static-api/ saat build, jadi tetap tersedia di CDN.
const STATIC_BASE = import.meta.env.VITE_STATIC_API_BASE || '/static-api';

// Peta endpoint API -> nama file snapshot.
const STATIC_FILES = {
  '/api/health': 'health.json',
  '/api/dashboard': 'dashboard.json',
  '/api/price-history': 'price-history.json',
  '/api/forecast': 'forecast.json',
  '/api/sentiment': 'sentiment.json',
  '/api/sentiment-status': 'sentiment-status.json',
  '/api/news': 'news.json',
  '/api/live': 'live.json',
};

async function requestJson(path, signal) {
  const response = await fetch(`${ML}${path}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      `${response.status} ${response.statusText}: ${
        body.detail || path
      }`
    );
  }

  return body;
}

// Fallback ke snapshot statis saat backend tidak dapat dihubungi.
// Dipakai supaya frontend tetap menampilkan data di hosting tanpa Python.
async function requestStatic(path, signal) {
  const clean = path.split('?')[0];

  let file = STATIC_FILES[clean];
  if (!file && clean === '/api/proyeksi') {
    // Horizon 1-12 bulan, satu file per nilai bulan.
    const bulan = new URLSearchParams(path.split('?')[1] || '').get('bulan');
    if (bulan) file = `proyeksi-${bulan}.json`;
  }
  if (!file) throw new Error(`Tidak ada snapshot statis untuk ${path}`);

  const response = await fetch(`${STATIC_BASE}/${file}`, {
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(
      `Snapshot statis ${file} tidak tersedia (${response.status})`
    );
  }

  return response.json();
}

// Coba backend dulu. Kalau tidak bisa dihubungi (offline, hosting tanpa
// Python, backend mati), pakai snapshot statis sebagai cadangan.
async function request(path, signal) {
  try {
    return await requestJson(path, signal);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return requestStatic(path, signal);
  }
}

// Endpoint yang benar-benar tersedia di FastAPI 2.0.0
export const api = {
  health: (signal) =>
    request('/api/health', signal),

  dashboard: (signal) =>
    request('/api/dashboard', signal),

  gold: (signal) =>
    request('/api/gold', signal),

  live: (signal) =>
    request('/api/live', signal),

  priceHistory: (days = 1825, signal) =>
    request(`/api/price-history?days=${days}`, signal),

  forecast: (signal) =>
    request('/api/forecast', signal),

  // Perkiraan horizon 1-12 bulan untuk halaman Dashboard.
  // Endpoint terpisah supaya /api/forecast hanya dipakai Validasi Model.
  forecastForHorizon: (months, signal) =>
    request(
      `/api/proyeksi?bulan=${encodeURIComponent(months)}`,
      signal
    ),

  validation: (signal) =>
    request('/api/validation', signal),

  sentiment: (signal) =>
    request('/api/sentiment', signal),

  news: (params = {}, signal) => {
    const search = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      search.set(key, String(value));
    });
    const qs = search.toString();
    return request(`/api/news${qs ? `?${qs}` : ''}`, signal);
  },

  newsRefresh: (signal) =>
    request('/api/news/refresh', signal),

  marketPanel: (signal) =>
    request('/api/market-panel', signal),
};

// ========================================
// DATA NORMALIZATION
// ========================================

export function unwrap(value) {
  if (
    value &&
    typeof value === 'object' &&
    'data' in value &&
    !Array.isArray(value.data)
  ) {
    return value.data;
  }

  return value;
}

export function asArray(value) {
  if (Array.isArray(value)) return value;

  if (Array.isArray(value?.items)) return value.items;
  if (Array.isArray(value?.history)) return value.history;
  if (Array.isArray(value?.latest_news)) return value.latest_news;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.rows)) return value.rows;

  return [];
}

export function toNumber(value) {
  if (value === null || value === undefined || value === '') {
    return NaN;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : NaN;
}

export function normalizePriceRows(raw) {
  const data = unwrap(raw) || {};

  if (
    Array.isArray(data.dates) &&
    Array.isArray(data.closes)
  ) {
    return data.dates
      .map((date, index) => ({
        date,
        price: toNumber(data.closes[index]),
      }))
      .filter((row) => row.date && Number.isFinite(row.price));
  }

  return asArray(data)
    .map((row) => ({
      date: row.date || row.Date || row.tanggal,
      price: toNumber(
        row.price ?? row.close ?? row.Close ?? row.harga
      ),
    }))
    .filter((row) => row.date && Number.isFinite(row.price))
    .sort((a, b) =>
      String(a.date).localeCompare(String(b.date))
    );
}

export function normalizeForecast(raw) {
  const data = unwrap(raw) || {};

  const dates = data.dates || data.date || [];
  const actual = data.actual || data.aktual || [];
  const predicted =
    data.predicted ||
    data.prediction ||
    data.prediksi ||
    [];
  const baseline = data.baseline || [];

  if (!Array.isArray(dates)) return [];

  return dates.map((date, index) => ({
    date,
    actual: toNumber(actual[index]),
    predicted: toNumber(predicted[index]),
    baseline: toNumber(baseline[index]),
  })).filter((row) =>
    row.date &&
    [
      row.actual,
      row.predicted,
      row.baseline,
    ].every(Number.isFinite)
  );
}

export function normalizeSentiment(raw) {
  const data = unwrap(raw) || {};

  // Backend baru mengirim ringkasan di ``summary`` (lihat news_store.get_sentiment).
  const summary = data.summary || {};

  const counts =
    data.counts ||
    summary.counts ||
    data.sentiment_counts ||
    {};

  const suppliedPercent =
    data.percent ||
    summary.percent ||
    {};

  const positive = Number(
    counts.positive ?? counts.positif ?? 0
  );

  const neutral = Number(
    counts.neutral ?? counts.netral ?? 0
  );

  const negative = Number(
    counts.negative ?? counts.negatif ?? 0
  );

  const total =
    Number(data.total_records ?? data.total ?? summary.total ?? 0) ||
    positive + neutral + negative;

  function getPercent(key, count) {
    const supplied = toNumber(suppliedPercent[key]);

    if (Number.isFinite(supplied)) return supplied;

    return total > 0 ? count / total * 100 : 0;
  }

  return {
    total,

    counts: {
      positive,
      neutral,
      negative,
    },

    percent: {
      positive: getPercent('positive', positive),
      neutral: getPercent('neutral', neutral),
      negative: getPercent('negative', negative),
    },

    trend: asArray(data.trend).map((row) => ({
      date: row.date || row.tanggal,
      positive: Number(row.positive ?? 0),
      neutral: Number(row.neutral ?? 0),
      negative: Number(row.negative ?? 0),
    })).filter((row) => row.date),

  };
}

// Hasilkan struktur seri prediksi horizon panjang dari backend
// ``/api/proyeksi?bulan=N``. Backend mengirim:
//
//   { data_status, bulan, summary: {bulan, tanggal_acuan, tanggal_target,
//     harga_awal, harga_prediksi, return_prediksi_persen}, series: [...],
//     catatan: [] }
//
// Frontend dapat menampilkan tabel sederhana dan grafik garis.
export function normalizeLongHorizon(raw) {
  const data = unwrap(raw) || {};

  // Versi lama membungkus blok horizon di dalam "long_horizon".
  const block = data.long_horizon || data;

  if (!block || block.data_status !== 'ready') {
    return {
      ready: false,
      message: block?.message || 'Prediksi horizon panjang belum tersedia.',
      months: Number(data.month ?? block.month ?? 0),
      summary: null,
      series: [],
      notes: [],
    };
  }

  const summary = block.summary || {};
  const series = Array.isArray(block.series) ? block.series : [];

  return {
    ready: true,
    message: null,
    months: Number(summary.bulan ?? block.bulan ?? series.length),
    summary,
    series: series.map((row, index) => ({
      bulan_ke: Number(row.bulan_ke ?? index + 1),
      tanggal_acuan: row.tanggal_acuan || row.tanggal_awal || null,
      tanggal_target: row.tanggal_target || null,
      harga_awal: toNumber(row.harga_awal),
      harga_prediksi: toNumber(row.harga_prediksi),
      return_prediksi_persen: toNumber(row.return_prediksi_persen),
    })),
    notes: Array.isArray(block.catatan) ? block.catatan : [],
  };
}

// Ringkasan sentimen jendela 30 hari sebelum tanggal acuan (penahan sinyal).
export function normalizeSentimentWindow(raw) {
  const data = unwrap(raw) || {};
  const window = data.window_30_hari || data.jendela_30_hari || null;

  if (!window) {
    return {
      ready: false,
      total: 0,
      counts: { positive: 0, neutral: 0, negative: 0 },
      percent: { positive: 0, neutral: 0, negative: 0 },
      mulai: null,
      selesai: null,
      tanggal_acuan: null,
    };
  }

  const counts = window.counts || {};
  const percent = window.percent || {};

  return {
    ready: true,
    total: Number(window.total) || 0,
    counts: {
      positive: Number(counts.positive) || 0,
      neutral: Number(counts.neutral) || 0,
      negative: Number(counts.negative) || 0,
    },
    percent: {
      positive: toNumber(percent.positive),
      neutral: toNumber(percent.neutral),
      negative: toNumber(percent.negative),
    },
    mulai: window.mulai || null,
    selesai: window.selesai || null,
    tanggal_acuan: window.tanggal_acuan || null,
    data_terakhir: window.data_terakhir || null,
  };
}

export function normalizeNews(raw) {
  const data = unwrap(raw) || {};
  const items = asArray(data);

  const meta = {
    totalMatches: Number(data.total_matches) || items.length,
    liveCount: Number(data.live_count) || 0,
    archiveCount: Number(data.archive_count) || 0,
    appliedOrigin: data.applied_origin || 'all',
    appliedOrder: data.applied_order || 'desc',
    lastRefresh: data.last_refresh || null,
    finbert: data.finbert || null,
    dataStatus: data.data_status || 'ready',
  };

  const rows = items.map((row, index) => ({
    id: row.id ?? `${row.date || 'news'}-${index}`,
    categories: Array.isArray(row.categories) && row.categories.length
      ? row.categories
      : [row.category || row.kategori || row.kategori_indikator || '-'],
    confidence: toNumber(row.confidence),
    date: row.date || row.tanggal || '-',
    title: row.title || row.judul || 'Judul tidak tersedia',
    source: row.source || row.sumber || 'Tidak diketahui',
    category:
      row.category ||
      row.kategori ||
      row.kategori_indikator ||
      '-',
    sentiment: normalizeSentimentLabel(
      row.sentiment || row.sentimen
    ),
    url: row.url || row.link || '',
    origin: row.origin || null,
  }));

  return { items: rows, meta };
}

// Hasilkan ringkasan filter berita (total hasil, urutan & origin dipakai).
export function normalizeNewsMeta(raw) {
  const data = unwrap(raw) || {};
  const items = asArray(data);

  return {
    items: items.map((row, index) => ({
      id: row.id ?? `${row.date || 'news'}-${index}`,
      date: row.date || row.tanggal || '-',
      origin: row.origin || null,
    })),
    totalMatches: Number(data.total_matches) || items.length,
    appliedOrder: data.applied_order || 'desc',
    appliedOrigin: data.applied_origin || 'all',
    liveCount: Number(data.live_count) || 0,
    archiveCount: Number(data.archive_count) || 0,
    categories: Array.isArray(data.categories) ? data.categories : [],
  };
}

export function normalizeSentimentLabel(value) {
  const label = String(value || '').toLowerCase();

  if (label.includes('positive') || label.includes('positif')) {
    return 'positive';
  }

  if (label.includes('negative') || label.includes('negatif')) {
    return 'negative';
  }

  if (label.includes('neutral') || label.includes('netral')) {
    return 'neutral';
  }

  return 'unknown';
}

export function formatUSD(value, compact = false) {
  const number = toNumber(value);

  if (!Number.isFinite(number)) return '—';

  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    notation: compact ? 'compact' : 'standard',
  }).format(number);
}

export function formatPercent(value) {
  const number = toNumber(value);

  return Number.isFinite(number)
    ? `${number.toFixed(2)}%`
    : '—';
}

export function safeDateLabel(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}