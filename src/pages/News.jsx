import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Filter,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  SortDesc,
  SortAsc,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import Panel from '../components/Panel';
import { EmptyState, LoadingState } from '../components/EmptyState';
import useApiResource from '../hooks/useApiResource';
import { api, normalizeNews, safeDateLabel } from '../lib/api';

const SENTIMENTS = [
  { value: 'all', label: 'Semua sentimen' },
  { value: 'positive', label: 'Positif' },
  { value: 'neutral', label: 'Netral' },
  { value: 'negative', label: 'Negatif' },
];

const ORIGINS = [
  { value: 'all', label: 'Semua sumber' },
  { value: 'live', label: 'Real-time (Google News)' },
  { value: 'archive', label: 'Arsip (FinBERT)' },
];

const ORDERS = [
  { value: 'desc', label: 'Terbaru dulu', icon: SortDesc },
  { value: 'asc', label: 'Terlama dulu', icon: SortAsc },
];

const PAGE_SIZE = 12;
const AUTO_REFRESH_MS = 60_000;

function SentimentTag({ sentiment }) {
  const labels = { positive: 'Positif', neutral: 'Netral', negative: 'Negatif', unknown: 'Belum diklasifikasi' };
  const classes = { positive: 'status-positive', neutral: 'status-neutral', negative: 'status-negative', unknown: 'status-muted' };
  return <span className={`status-chip ${classes[sentiment] || classes.unknown}`}>{labels[sentiment] || labels.unknown}</span>;
}

function OriginTag({ origin }) {
  if (origin === 'live') {
    return <span className="rounded-md bg-emerald-400/10 px-2 py-1 text-[10px] font-semibold text-emerald-300">Real-time</span>;
  }
  if (origin === 'archive' || origin === 'arsip') {
    return <span className="rounded-md bg-sky-400/10 px-2 py-1 text-[10px] font-semibold text-sky-300">Arsip</span>;
  }
  return <span className="rounded-md bg-white/[.045] px-2 py-1 text-[10px] text-slate-500">—</span>;
}

export default function News() {
  // ---- filter state ----
  const [query, setQuery] = useState('');
  const [sentiment, setSentiment] = useState('all');
  const [category, setCategory] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [order, setOrder] = useState('desc');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);

  // applied filters = values used to actually fetch. They update after a
  // short debounce so we do not spam the backend while the user types.
  const [appliedQuery, setAppliedQuery] = useState('');
  const debounceRef = useRef(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setAppliedQuery(query.trim());
      setPage(1);
    }, 350);
    return () => debounceRef.current && clearTimeout(debounceRef.current);
  }, [query]);

  const params = useMemo(
    () => ({
      q: appliedQuery,
      sentiment: sentiment === 'all' ? '' : sentiment,
      category: category === 'all' ? '' : category,
      origin,
      date_from: dateFrom,
      date_to: dateTo,
      order,
      limit: 1000,
    }),
    [appliedQuery, sentiment, category, origin, dateFrom, dateTo, order]
  );

  const loader = useCallback((signal) => api.news(params, signal), [
    params,
  ]);

  const resource = useApiResource(loader, refreshKey);
  const { items: news, meta } = useMemo(
    () => normalizeNews(resource.data),
    [resource.data]
  );

  // auto-refresh data every minute (real-time).
  useEffect(() => {
    const id = window.setInterval(() => setRefreshKey((v) => v + 1), AUTO_REFRESH_MS);
    return () => window.clearInterval(id);
  }, []);

  const categories = useMemo(
    () => [
      ...new Set(
        news.flatMap((item) => [item.category, ...(item.categories || [])])
      ),
    ]
      .filter((value) => value && value !== '-')
      .sort(),
    [news]
  );

  const filtered = useMemo(() => {
    const q = appliedQuery.toLowerCase();
    return news
      .filter((item) => {
        if (q) {
          const haystack = `${item.title} ${item.source} ${item.categories.join(' ')}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (sentiment !== 'all' && item.sentiment !== sentiment) return false;
        if (category !== 'all' && !item.categories.includes(category)) return false;
        if (origin !== 'all' && item.origin && item.origin !== origin && !(origin === 'archive' && item.origin === 'arsip')) {
          return false;
        }
        // Rentang tanggal ikut difilter di sisi klien supaya tetap jalan
        // pada mode statis, ketika tidak ada server yang memfilter.
        if (dateFrom && String(item.date) < dateFrom) return false;
        if (dateTo && String(item.date) > dateTo) return false;
        return true;
      })
      .sort((a, b) => {
        const cmp = String(a.date).localeCompare(String(b.date));
        return order === 'asc' ? cmp : -cmp;
      });
  }, [news, appliedQuery, sentiment, category, origin, order, dateFrom, dateTo]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const sentimentCount = (key) => news.filter((item) => item.sentiment === key).length;
  const liveVisible = filtered.filter((i) => i.origin === 'live').length;
  const archiveVisible = filtered.filter((i) => i.origin === 'archive' || i.origin === 'arsip').length;

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  const resetFilters = () => {
    setQuery('');
    setSentiment('all');
    setCategory('all');
    setOrigin('all');
    setOrder('desc');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setAppliedQuery('');
    setRefreshKey((v) => v + 1);
  };

  const manualRefresh = () => {
    setRefreshKey((v) => v + 1);
  };

  const lastRefreshLabel = meta.lastRefresh
    ? new Date(meta.lastRefresh).toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
    : resource.updatedAt
    ? resource.updatedAt.toLocaleString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
    : '—';

  return (
    <>
      <PageHeader
        eyebrow="Economic intelligence"
        title="Economic"
        highlight="News"
        description="Jelajahi berita ekonomi real-time (Google News) dan arsip FinBERT. Gunakan filter rentang waktu, sumber, kategori, dan sentimen untuk menemukan berita sesuai kebutuhan Anda."
        actions={
          <div className="flex items-center gap-2">
            <button onClick={manualRefresh} className="action-button" title="Muat ulang sekarang">
              <RefreshCw size={13} /> Muat ulang
            </button>
            <button onClick={resetFilters} className="action-button" title="Reset semua filter">
              <RotateCcw size={13} /> Reset
            </button>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 grid-cols-2 sm:grid-cols-4">
        <div className="rounded-xl border border-white/[.07] bg-[#11151a] p-4">
          <p className="text-[10px] text-slate-500">Total berita</p>
          <p className="mt-2 font-mono text-2xl font-semibold">{news.length.toLocaleString('en-US')}</p>
          <p className="mt-1 text-[10px] text-slate-600">
            {meta.liveCount > 0 || meta.archiveCount > 0
              ? `${meta.liveCount.toLocaleString('en-US')} real-time · ${meta.archiveCount.toLocaleString('en-US')} arsip`
              : 'Terakhir: ' + lastRefreshLabel}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-400/15 bg-emerald-400/[.035] p-4">
          <p className="text-[10px] text-emerald-300/70">Positif</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">{sentimentCount('positive').toLocaleString('en-US')}</p>
          <p className="mt-1 text-[10px] text-slate-600">{liveVisible.toLocaleString('en-US')} real-time · {archiveVisible.toLocaleString('en-US')} arsip (hasil filter)</p>
        </div>
        <div className="rounded-xl border border-sky-400/15 bg-sky-400/[.035] p-4">
          <p className="text-[10px] text-sky-300/70">Netral</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-sky-300">{sentimentCount('neutral').toLocaleString('en-US')}</p>
          <p className="mt-1 text-[10px] text-slate-600">FinBERT: {meta.finbert?.includes('aktif') ? 'aktif' : 'non-aktif'}</p>
        </div>
        <div className="rounded-xl border border-rose-400/15 bg-rose-400/[.035] p-4">
          <p className="text-[10px] text-rose-300/70">Negatif</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-rose-300">{sentimentCount('negative').toLocaleString('en-US')}</p>
          <p className="mt-1 text-[10px] text-slate-600">Update terakhir: {lastRefreshLabel}</p>
        </div>
      </div>

      <Panel
        title="News monitor"
        subtitle="Cari judul/sumber, pilih rentang waktu, lalu persempit hasil berdasarkan sentimen, kategori, dan sumber berita."
        action={
          <div className="flex items-center gap-3">
            <span className="text-[10px] text-slate-500">{filtered.length.toLocaleString('en-US')} hasil</span>
            <span className="text-[10px] text-slate-600">·</span>
            <span className="text-[10px] text-slate-500">Auto-refresh 60 dtk</span>
          </div>
        }
      >
        <div className="mb-3 grid gap-2 lg:grid-cols-[minmax(220px,1fr)_200px_200px_200px_140px]">
          <label className="relative block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              type="search"
              placeholder="Cari judul, sumber, atau kata kunci…"
              className="control-input w-full pl-9"
            />
          </label>
          <label className="relative">
            <Filter size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select
              value={sentiment}
              onChange={(event) => changeFilter(setSentiment)(event.target.value)}
              className="control-select w-full pl-9"
            >
              {SENTIMENTS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="relative">
            <SlidersHorizontal size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select
              value={category}
              onChange={(event) => changeFilter(setCategory)(event.target.value)}
              className="control-select w-full pl-9"
            >
              <option value="all">Semua kategori</option>
              {categories.map((value) => (
                <option key={value} value={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="relative">
            <Calendar size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <select
              value={origin}
              onChange={(event) => changeFilter(setOrigin)(event.target.value)}
              className="control-select w-full pl-9"
            >
              {ORIGINS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
          <label className="relative">
            {order === 'desc' ? (
              <SortDesc size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            ) : (
              <SortAsc size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            )}
            <select
              value={order}
              onChange={(event) => changeFilter(setOrder)(event.target.value)}
              className="control-select w-full pl-9"
            >
              {ORDERS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mb-5 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Dari tanggal</span>
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => changeFilter(setDateFrom)(event.target.value)}
              className="control-input"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Sampai tanggal</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => changeFilter(setDateTo)(event.target.value)}
              className="control-input"
            />
          </label>
          <div className="flex items-end gap-2">
            <button
              onClick={() => { setDateFrom(''); setDateTo(''); setPage(1); }}
              className="action-button"
              title="Hapus rentang waktu"
            >
              <Calendar size={13} /> Semua tanggal
            </button>
          </div>
        </div>

        {resource.loading ? (
          <LoadingState label="Mengambil berita ekonomi" />
        ) : resource.error ? (
          <EmptyState title="Berita belum dapat dimuat" description={resource.error.message} error />
        ) : visible.length === 0 ? (
          <EmptyState
            title="Tidak ada berita yang cocok"
            description={
              origin === 'live'
                ? 'Belum ada berita real-time yang cocok dengan filter. Coba rentang tanggal yang lebih baru atau reset filter.'
                : origin === 'archive'
                ? 'Arsip FinBERT tidak memiliki berita pada rentang ini. Coba perpanjang rentang tanggal.'
                : 'Ubah kata kunci, rentang tanggal, atau filter untuk melihat hasil lainnya.'
            }
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-32">Tanggal</th>
                    <th>Judul berita</th>
                    <th className="w-40">Sumber</th>
                    <th className="w-28">Asal</th>
                    <th className="w-44">Kategori</th>
                    <th className="w-36">Sentimen</th>
                    <th className="w-20 text-right">Tautan</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap text-slate-500">{safeDateLabel(item.date)}</td>
                      <td><p className="max-w-2xl font-medium leading-5 text-slate-200">{item.title}</p></td>
                      <td>{item.source}</td>
                      <td><OriginTag origin={item.origin} /></td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {item.categories.map((c) => (
                            <span key={c} className="rounded-md bg-white/[.045] px-2 py-1 text-[10px] text-slate-400">{c}</span>
                          ))}
                        </div>
                      </td>
                      <td><SentimentTag sentiment={item.sentiment} /></td>
                      <td className="text-right">
                        {item.url && item.url !== '#' ? (
                          <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#e2bd62] hover:text-[#f5d989]">
                            Buka <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="text-[10px] text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-2 md:hidden">
              {visible.map((item) => (
                <article key={item.id} className="rounded-xl border border-white/[.07] bg-[#0c1015] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[10px] text-slate-500">{safeDateLabel(item.date)} · {item.source}</span>
                    <div className="flex items-center gap-1.5">
                      <OriginTag origin={item.origin} />
                      <SentimentTag sentiment={item.sentiment} />
                    </div>
                  </div>
                  <h3 className="mt-3 text-sm font-medium leading-6 text-slate-200">{item.title}</h3>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-[10px] text-slate-500">{item.categories.join(' · ')}</span>
                    {item.url && item.url !== '#' && (
                      <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-[#e2bd62]">
                        Buka berita <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-3 border-t border-white/[.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] text-slate-500">
                Menampilkan {filtered.length ? (safePage - 1) * PAGE_SIZE + 1 : 0}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} dari {filtered.length.toLocaleString('en-US')} berita
                {meta.totalMatches && meta.totalMatches !== filtered.length
                  ? ` (total cocok: ${meta.totalMatches.toLocaleString('en-US')})`
                  : ''}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  disabled={safePage === 1}
                  className="page-button"
                >
                  Sebelumnya
                </button>
                <span className="min-w-16 text-center text-[10px] text-slate-500">{safePage} / {pages}</span>
                <button
                  onClick={() => setPage((value) => Math.min(pages, value + 1))}
                  disabled={safePage === pages}
                  className="page-button"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
