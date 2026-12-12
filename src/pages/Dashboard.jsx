import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  Activity,
} from 'lucide-react';

import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import Panel from '../components/Panel';
import ChartPanel from '../components/ChartPanel';
import { EmptyState, LoadingState } from '../components/EmptyState';
import StatusPill from '../components/StatusPill';
import useApiResource from '../hooks/useApiResource';

import {
  api,
  formatUSD,
  normalizeLongHorizon,
  normalizePriceRows,
  toNumber,
} from '../lib/api';
import { useGoldMarketStatus } from '../lib/market';

const SIGNAL_STYLE = {
  BUY: { text: 'text-emerald-300', box: 'border-emerald-300/25 bg-emerald-300/[.06]' },
  HOLD: { text: 'text-amber-200', box: 'border-amber-300/25 bg-amber-300/[.06]' },
  SELL: { text: 'text-rose-300', box: 'border-rose-300/25 bg-rose-300/[.06]' },
};

const LIVE_REFRESH_MS = 30000;

// Loader di luar komponen agar tidak memicu request berulang saat render.
const loadHistory = (signal) => api.priceHistory(1825, signal);

function signedPercent(value) {
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number >= 0 ? '+' : ''}${number.toFixed(2)}%`
    : '—';
}

function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
}

// Harga Yahoo diperiksa setiap 30 detik saat pasar buka.
// Keputusan tetap berasal dari prediksi XGBoost backend.
function useLiveQuote(refreshKey, isMarketOpen) {
  const [state, setState] = useState({ data: null, error: null, loading: true });

  useEffect(() => {
    let active = true;
    let controller = null;

    const load = () => {
      if (controller) controller.abort();
      controller = new AbortController();
      api
        .live(controller.signal)
        .then((data) => {
          if (active) setState({ data, error: null, loading: false });
        })
        .catch((error) => {
          if (active && error.name !== 'AbortError') {
            setState((current) => ({ ...current, error, loading: false }));
          }
        });
    };

    load();
    const timer = isMarketOpen ? setInterval(load, LIVE_REFRESH_MS) : null;

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      if (controller) controller.abort();
    };
  }, [refreshKey, isMarketOpen]);

  return state;
}

// Keputusan diambil dari penutupan. Backend mengirim sinyal dari penutupan
// (lihat live_service.py): tanggal_penutupan, harga_penutupan,
// sinyal_penutupan, perkiraan_persen, harga_perkiraan, target_date, alasan.
function decisionFromLive(live) {
  if (!live) return null;
  return {
    signal: live.sinyal_penutupan || live.sinyal,
    predictedPct: toNumber(live.perkiraan_persen),
    predictedPrice: toNumber(live.harga_perkiraan),
    target: live.target_date,
    asOf: live.tanggal_penutupan,
    closePrice: toNumber(live.harga_penutupan),
    reasons: Array.isArray(live.alasan) ? live.alasan : [],
  };
}

function LiveCard({ live, market }) {
  const data = live.data;
  const price = toNumber(data?.harga_live);
  const hasLive = Number.isFinite(price);
  const isMarketOpen = market?.isOpen ?? true;

  const quoteStatus = data?.quote_status;

  const statusText = !isMarketOpen
    ? market.label
    : !hasLive
      ? 'Quote intraday tidak tersedia'
      : quoteStatus === 'live'
        ? 'Quote terbaru'
        : quoteStatus === 'delayed'
          ? 'Quote tertunda'
          : 'Data intraday';

  const timestamp =
    data?.quote_timestamp || data?.updated_at;

  return (
    <section className="flex flex-col justify-between rounded-xl border border-white/[.075] bg-[#0f151a] p-5 sm:p-6">
      <div>
        <p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
          Harga Yahoo Finance · GC=F
        </p>

        <p className="mt-1 text-[9px] text-slate-600">
          {isMarketOpen
            ? 'Intraday tertunda · hanya informasi'
            : 'Pasar tutup · quote terakhir sebelum tutup'}
        </p>
      </div>

      <div className="my-4">
        {live.loading && !data ? (
          <p className="text-2xl font-semibold text-slate-500">
            Memuat…
          </p>
        ) : hasLive ? (
          <p className="font-mono text-[clamp(1.8rem,4vw,2.6rem)] font-semibold leading-none text-white">
            ${formatUSD(price)}
          </p>
        ) : (
          <p className="font-mono text-lg text-amber-200">
            Tidak ada data live
          </p>
        )}
      </div>

      <div className="grid gap-2">
        <StatusPill online={isMarketOpen && hasLive}>
          {statusText}
        </StatusPill>

        <p className="text-[9px] text-slate-500">
          {isMarketOpen ? 'Waktu quote' : 'Quote terakhir'}: {formatTime(timestamp)}
        </p>

        <p className="text-[9px] text-slate-500">
          {isMarketOpen
            ? 'Pemeriksaan otomatis setiap 30 detik'
            : market?.detail || 'Pasar tutup, pemeriksaan intraday dijeda'}
        </p>

        <p className="border-t border-white/[.06] pt-2 text-[8px] leading-5 text-slate-600">
          Harga futures emas GC=F dari Yahoo Finance.
          Data dapat mengalami keterlambatan dan tidak dipakai untuk
          menghitung sinyal.
        </p>
      </div>
    </section>
  );
}

function CloseCard({ closePrice, closeDate, closeChange }) {
  const hasClose = Number.isFinite(closePrice);
  const hasChange = Number.isFinite(closeChange);

  return (
    <section className="flex flex-col justify-between rounded-xl border border-[#d8b45c]/20 bg-[linear-gradient(120deg,#171b1d_0%,#11171b_56%,#17150f_100%)] p-5 sm:p-6">
      <div>
        <p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-[#d7b85f]">
          Penutupan terakhir
        </p>
        <p className="mt-1 text-[9px] text-slate-500">
          Dasar perhitungan model
        </p>
      </div>

      <div className="my-4">
        <p className="font-mono text-[clamp(1.8rem,4vw,2.6rem)] font-semibold leading-none text-white">
          {hasClose ? `$${formatUSD(closePrice)}` : '—'}
        </p>
        <p className="mt-2 text-[10px] text-slate-400">
          Tanggal {closeDate}
        </p>
      </div>

      <div className="flex items-center justify-between border-t border-white/[.06] pt-3">
        <span className="text-[8px] font-bold uppercase tracking-[.15em] text-slate-500">
          Perubahan penutupan
        </span>
        <span
          className={`inline-flex items-center gap-1 font-mono text-sm font-semibold ${
            hasChange
              ? closeChange >= 0
                ? 'text-emerald-300'
                : 'text-rose-300'
              : 'text-slate-300'
          }`}
        >
          {hasChange && (closeChange >= 0
            ? <ArrowUpRight size={13} />
            : <ArrowDownRight size={13} />)}
          {hasChange ? `${closeChange.toFixed(2)}%` : '—'}
        </span>
      </div>
    </section>
  );
}

function DecisionCard({ decision, error }) {
  if (!decision || !SIGNAL_STYLE[decision.signal]) {
    return (
      <section className="rounded-xl border border-white/[.075] bg-[#0f151a] p-5 sm:p-6">
        <p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
          Indikasi keputusan
        </p>
        <div className="mt-4 flex items-start gap-3 rounded-lg border border-amber-300/10 bg-amber-300/[.035] p-4">
          <ShieldAlert size={17} className="mt-0.5 shrink-0 text-amber-200" />
          <p className="text-[10px] leading-5 text-slate-400">
            {error
              ? 'Backend belum terhubung, sehingga indikasi belum bisa ditampilkan.'
              : 'Indikasi belum tersedia dari backend.'}
          </p>
        </div>
      </section>
    );
  }

  const style = SIGNAL_STYLE[decision.signal];
  const predictedPriceText = Number.isFinite(decision.predictedPrice)
    ? `$${formatUSD(decision.predictedPrice)}`
    : '—';
  const closePriceText = Number.isFinite(decision.closePrice)
    ? `$${formatUSD(decision.closePrice)}`
    : '—';

  return (
    <section className={`rounded-xl border p-5 sm:p-6 ${style.box}`}>
      <p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
        Indikasi keputusan
      </p>

      <p className={`mt-2 font-mono text-4xl font-bold ${style.text}`}>
        {decision.signal}
      </p>

      <p className="mt-1 text-[9px] text-slate-500">
        Dihitung dari penutupan {decision.asOf || '—'} · {closePriceText}
      </p>

      <div className="mt-4 grid gap-1.5 border-t border-white/[.06] pt-3 text-[10px]">
        <div className="flex justify-between">
          <span className="text-slate-500">Perkiraan 21 hari</span>
          <span className="font-mono text-slate-200">{signedPercent(decision.predictedPct)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Harga perkiraan</span>
          <span className="font-mono text-slate-200">{predictedPriceText}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Target</span>
          <span className="font-mono text-slate-200">{decision.target || '—'}</span>
        </div>
      </div>

      {decision.reasons.length > 0 && (
        <ul className="mt-4 grid gap-1.5 text-[9px] leading-5 text-slate-400">
          {decision.reasons.map((reason) => (
            <li key={reason}>• {reason}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [forecastMonths, setForecastMonths] = useState(3);

  const market = useGoldMarketStatus();
  const live = useLiveQuote(refreshKey, market.isOpen);
  const history = useApiResource(loadHistory, refreshKey);

  const decision = useMemo(() => decisionFromLive(live.data), [live.data]);

  const priceRows = useMemo(() => normalizePriceRows(history.data), [history.data]);

  // Prediksi horizon panjang (1-12 bulan). Loader di-memoize supaya
  // tidak request berulang ketika komponen render ulang di state lain.
  const forecastLoader = useCallback(
    (signal) => api.forecastForHorizon(forecastMonths, signal),
    [forecastMonths]
  );
  // refreshKey dimasukkan lewat argumen kedua useApiResource agar saat
  // tombol "Refresh data" ditekan, payload forecast juga ikut dimuat ulang.
  const forecastResource = useApiResource(forecastLoader, refreshKey);

  const longHorizon = useMemo(
    () => normalizeLongHorizon(forecastResource.data),
    [forecastResource.data]
  );

  const latest = priceRows.at(-1);
  const previous = priceRows.at(-2);

  // Penutupan: pakai nilai dari backend, jika tidak ada pakai data historis terakhir.
  const closePrice = Number.isFinite(decision?.closePrice)
    ? decision.closePrice
    : latest?.price ?? NaN;

  const closeDate = decision?.asOf || latest?.date || '—';

  // Perubahan penutupan: close terakhir dibanding close sebelumnya.
  const closeChange =
    latest && previous && previous.price !== 0
      ? ((latest.price - previous.price) / previous.price) * 100
      : NaN;

  return (
    <>
      <PageHeader
        eyebrow="Dashboard"
        title="Dashboard"
        highlight="terminal"
        description="Harga live tertunda untuk pemantauan, penutupan terakhir sebagai dasar perhitungan, dan indikasi BUY, HOLD, atau SELL."
        actions={
          <button onClick={() => setRefreshKey((value) => value + 1)} className="action-button">
            <RefreshCw size={13} />
            Refresh data
          </button>
        }
      />

      {/* TIGA BAGIAN: live, penutupan, keputusan */}
      <div className="mb-4 grid gap-3 xl:grid-cols-3">
        <LiveCard live={live} market={market} />
        <CloseCard closePrice={closePrice} closeDate={closeDate} closeChange={closeChange} />
        <DecisionCard decision={decision} error={live.error} />
      </div>

      {/* RINGKASAN DATA */}
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
          Market data coverage
        </h2>
        <span className="text-[8px] text-slate-700">Real backend response</span>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          label="Historical gold records"
          value={Number(priceRows.length || 0).toLocaleString('en-US')}
          note="Data harga harian GC=F"
          icon={TrendingUp}
          accent="gold"
        />
        <MetricCard
          label="Forecast horizon aktif"
          value={`${forecastMonths} bulan`}
          note={
            longHorizon.ready && Number.isFinite(longHorizon.summary?.return_prediksi_persen)
              ? `Perkiraan perubahan ${longHorizon.summary.return_prediksi_persen >= 0 ? '+' : ''}${longHorizon.summary.return_prediksi_persen.toFixed(2)}%`
              : 'Pilih horizon 1–12 bulan di bawah'
          }
          icon={CalendarRange}
          accent="blue"
        />
        <MetricCard
          label="Last historical date"
          value={latest?.date || '—'}
          note="Tanggal data historis terakhir"
          icon={Activity}
          accent="green"
        />
      </div>

      {/* GRAFIK */}
      <div className="mb-4">
        {history.loading ? (
          <Panel title="Price action · GC=F" subtitle="Memuat data historis">
            <LoadingState label="Fetching gold dataset" />
          </Panel>
        ) : history.error ? (
          <Panel title="Price action · GC=F">
            <EmptyState title="Price history unavailable" description={history.error.message} error />
          </Panel>
        ) : priceRows.length > 1 ? (
          <ChartPanel
            title="Price action · GC=F"
            subtitle="Harga penutupan harian. Gunakan filter periode, zoom, dan skala Y."
            rows={priceRows}
            datasets={[
              { key: 'price', label: 'Harga penutupan (USD)', color: '#e7bd58', fill: true },
            ]}
            money
            height={380}
          />
        ) : (
          <Panel title="Price action · GC=F">
            <EmptyState
              title="Historical data is empty"
              description="Backend belum mengembalikan cukup data untuk membuat grafik."
              error
            />
          </Panel>
        )}
      </div>

      {/* PREDIKSI MULTI-BULAN */}
      <ForecastPanel
        months={forecastMonths}
        onChangeMonths={setForecastMonths}
        resource={forecastResource}
        longHorizon={longHorizon}
      />

      {live.error && (
        <div className="mt-4">
          <EmptyState title="Live API error" description={live.error.message} error />
        </div>
      )}
    </>
  );
}

function ForecastPanel({ months, onChangeMonths, resource, longHorizon }) {
  const monthsOptions = useMemo(() => {
    const out = [];
    for (let m = 1; m <= 12; m += 1) out.push(m);
    return out;
  }, []);

  const series = longHorizon.series;
  const summary = longHorizon.summary;

  const chartRows = useMemo(() => {
    return series
      .filter((row) => row.tanggal_target)
      .map((row) => ({
        date: row.tanggal_target,
        // anchor baris pertama ke harga awal supaya garis tidak meloncat
        price: row.bulan_ke === 1 ? row.harga_awal : row.harga_prediksi,
        prediksi: row.harga_prediksi,
      }));
  }, [series]);

  // Baris terakhir seri = baris tabel "Bulan ke-N" = nilai kartu
  // "Harga perkiraan". Ketiganya memakai sumber angka yang sama.
  const lastRow = useMemo(() => {
    if (!series.length) return null;
    return series.reduce((best, row) =>
      Number(row.bulan_ke) > Number(best.bulan_ke) ? row : best
    );
  }, [series]);

  const startPrice = series[0]?.harga_awal;
  const endPrice = lastRow?.harga_prediksi;
  const endPct = lastRow?.return_prediksi_persen;

  const isUp = Number.isFinite(endPct) && endPct >= 0;

  return (
    <Panel
      title="Prediksi harga — beberapa bulan ke depan"
      subtitle="Perkiraan harga emas jangka menengah–panjang berbasis data historis harga dan inflasi CPI. Prediksi XGBoost 21 hari perdagangan di-compound sebanyak N kali. Hanya perkiraan, bukan jaminan pasar."
      action={
        <span className="rounded-md border border-amber-300/20 bg-amber-300/[.06] px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-amber-200">
          Estimasi · bukan jaminan
        </span>
      }
    >
      {/* Pemilih horizon: chip-button 1-12 bulan */}
      <div className="mb-5 rounded-xl border border-white/[.07] bg-[#0b0f13] p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <CalendarRange size={13} className="text-[#e2ba58]" />
            <span>Pilih horizon prediksi (bulan)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {monthsOptions.map((m) => {
              const active = m === months;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMonths(m)}
                  className={`min-w-9 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#e2ba58]/40 bg-[#e2ba58]/15 text-[#f5d989]'
                      : 'border-white/[.08] bg-[#0b0e12] text-slate-400 hover:border-white/[.18] hover:text-white'
                  }`}
                  aria-pressed={active}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
        <p className="mt-2 text-[10px] leading-5 text-slate-500">
          Horizon aktif: <span className="font-mono text-slate-200">{months} bulan</span> · backend men-compound return XGBoost satu langkah (21 hari) sebanyak {months} kali.
        </p>
      </div>
      {resource.loading ? (
        <LoadingState label={`Menghitung prediksi ${months} bulan ke depan`} />
      ) : resource.error ? (
        <EmptyState
          title="Prediksi belum dapat dimuat"
          description={resource.error.message}
          error
        />
      ) : !longHorizon.ready ? (
        <EmptyState
          title="Prediksi horizon panjang belum tersedia"
          description={longHorizon.message || 'Backend belum mengembalikan data prediksi.'}
          error
        />
      ) : (
        <div className="grid gap-5">
          {/* Ringkasan angka */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryItem
              label="Tanggal acuan"
              value={summary?.tanggal_acuan || '—'}
            />
            <SummaryItem
              label="Tanggal target"
              value={summary?.tanggal_target || '—'}
            />
            <SummaryItem
              label="Harga awal"
              value={
                Number.isFinite(startPrice)
                  ? `$${formatUSD(startPrice)}`
                  : '—'
              }
            />
            <SummaryItem
              label={`Harga perkiraan (${months} bulan)`}
              value={
                Number.isFinite(endPrice) ? `$${formatUSD(endPrice)}` : '—'
              }
              accent={isUp ? 'text-emerald-300' : 'text-rose-300'}
              sub={
                Number.isFinite(endPct)
                  ? `${endPct >= 0 ? '+' : ''}${endPct.toFixed(2)}% vs awal`
                  : null
              }
            />
          </div>

          {/* Grafik garis harga prediksi per bulan */}
          {chartRows.length > 1 ? (
            <ChartPanel
              title={`Lintasan harga prediksi · ${months} bulan`}
              subtitle="Setiap titik = harga perkiraan pada akhir bulan ke-N. Compound dari return XGBoost satu langkah."
              rows={chartRows}
              datasets={[
                {
                  key: 'prediksi',
                  label: 'Harga prediksi',
                  color: '#e7bd58',
                  fill: true,
                },
              ]}
              money
              height={300}
              showRange={false}
            />
          ) : (
            <EmptyState
              title="Grafik prediksi belum cukup"
              description="Diperlukan minimal dua titik untuk menampilkan garis prediksi."
            />
          )}

          {/* Tabel ringkasan per bulan */}
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-24">Bulan ke-</th>
                  <th className="w-40">Tanggal target</th>
                  <th className="w-36 text-right">Harga awal</th>
                  <th className="w-36 text-right">Harga prediksi</th>
                  <th className="w-36 text-right">Perubahan kumulatif</th>
                </tr>
              </thead>
              <tbody>
                {series.map((row) => {
                  const pct = row.return_prediksi_persen;
                  const positive = Number.isFinite(pct) && pct >= 0;
                  return (
                    <tr key={row.bulan_ke}>
                      <td className="font-mono font-semibold text-slate-200">
                        {row.bulan_ke}
                      </td>
                      <td className="whitespace-nowrap text-slate-400">
                        {row.tanggal_target || '—'}
                      </td>
                      <td className="text-right font-mono">
                        {Number.isFinite(row.harga_awal)
                          ? `$${formatUSD(row.harga_awal)}`
                          : '—'}
                      </td>
                      <td className="text-right font-mono text-slate-200">
                        {Number.isFinite(row.harga_prediksi)
                          ? `$${formatUSD(row.harga_prediksi)}`
                          : '—'}
                      </td>
                      <td
                        className={`text-right font-mono ${
                          Number.isFinite(pct)
                            ? positive
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                            : 'text-slate-500'
                        }`}
                      >
                        {Number.isFinite(pct)
                          ? `${positive ? '+' : ''}${pct.toFixed(2)}%`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {longHorizon.notes.length > 0 && (
            <ul className="grid gap-1.5 text-[10px] leading-5 text-slate-500">
              {longHorizon.notes.map((note) => (
                <li key={note}>• {note}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

function SummaryItem({ label, value, accent, sub }) {
  return (
    <div className="rounded-xl border border-white/[.07] bg-[#0c1116] p-4">
      <p className="text-[10px] uppercase tracking-wider text-slate-500">
        {label}
      </p>
      <p className={`mt-2 font-mono text-xl font-semibold ${accent || 'text-white'}`}>
        {value}
      </p>
      {sub && <p className="mt-1 text-[10px] text-slate-500">{sub}</p>}
    </div>
  );
}
