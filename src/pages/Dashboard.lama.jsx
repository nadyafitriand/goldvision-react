import { useMemo, useState } from 'react';

import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  Gauge,
  Newspaper,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import Panel from '../components/Panel';
import ChartPanel from '../components/ChartPanel';

import {
  EmptyState,
  LoadingState,
} from '../components/EmptyState';

import StatusPill from '../components/StatusPill';

import useApiResource from '../hooks/useApiResource';

import {
  api,
  formatUSD,
  normalizePriceRows,
  normalizeSentiment,
  toNumber,
  unwrap,
} from '../lib/api';


const SIGNAL_STYLE = {
  BUY: { text: 'text-emerald-300', box: 'border-emerald-300/25 bg-emerald-300/[.06]' },
  HOLD: { text: 'text-amber-200', box: 'border-amber-300/25 bg-amber-300/[.06]' },
  SELL: { text: 'text-rose-300', box: 'border-rose-300/25 bg-rose-300/[.06]' },
};

function signedPercent(value) {
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number >= 0 ? '+' : ''}${number.toFixed(2)}%`
    : '—';
}

function SignalBody({ recommendation, diagnostics }) {
  const signal = recommendation?.signal;
  const style = SIGNAL_STYLE[signal];
  const reasons = recommendation?.reasons || [];
  const warnings = recommendation?.warnings || [];
  const failsBaseline = diagnostics && diagnostics.beats_baseline === false;

  if (!signal || !style) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-amber-300/10 bg-amber-300/[.035] p-4">
        <ShieldAlert size={17} className="mt-0.5 shrink-0 text-amber-200" />
        <div>
          <p className="text-xs font-semibold text-slate-200">Sinyal belum tersedia</p>
          <p className="mt-2 text-[10px] leading-6 text-slate-500">
            {reasons[0] || 'Backend belum mengirim hasil aturan keputusan.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className={`flex items-center justify-between rounded-lg border p-4 ${style.box}`}>
        <div>
          <p className="text-[8px] font-bold uppercase tracking-[.18em] text-slate-500">
            Indikasi saat ini
          </p>
          <p className={`mt-1 font-mono text-3xl font-bold ${style.text}`}>{signal}</p>
        </div>
        <div className="text-right text-[9px] leading-5 text-slate-500">
          <p>Prediksi {signedPercent(recommendation.predicted_return_pct)}</p>
          <p>Ambang ±{recommendation.threshold_pct}% · {recommendation.horizon_trading_days} hari</p>
          <p>As of {recommendation.as_of_date || '—'}</p>
        </div>
      </div>

      <ul className="grid gap-1.5 text-[10px] leading-5 text-slate-400">
        {reasons.map((reason) => <li key={reason}>• {reason}</li>)}
      </ul>

      {warnings.length > 0 && (
        <ul className="grid gap-1.5 rounded-lg border border-amber-300/10 bg-amber-300/[.035] p-3 text-[9px] leading-5 text-amber-200/80">
          {warnings.map((warning) => <li key={warning}>⚠ {warning}</li>)}
        </ul>
      )}

      {failsBaseline && (
        <p className="rounded-lg border border-rose-300/10 bg-rose-300/[.035] p-3 text-[9px] leading-5 text-rose-200/80">
          Model check: MAE model {diagnostics.mae_model.toFixed(2)} lebih besar
          dari baseline harga terakhir {diagnostics.mae_baseline.toFixed(2)};
          rata-rata prediksi {signedPercent(diagnostics.mean_predicted_return_pct)} per hari
          vs aktual {signedPercent(diagnostics.mean_actual_return_pct)}
          ({diagnostics.period_start} s/d {diagnostics.period_end}).
        </p>
      )}
    </div>
  );
}

// Loader diletakkan di luar komponen agar tidak
// menyebabkan request berulang pada setiap render.
const loadHistory = (signal) =>
  api.priceHistory(1825, signal);


function SentimentBar({
  label,
  value,
  count,
  color,
}) {
  const percentage = Number.isFinite(Number(value))
    ? Number(value)
    : 0;

  const width = Math.max(0, Math.min(100, percentage));

  return (
    <div className="grid gap-1.5">

      <div className="flex items-center justify-between text-[10px]">
        <span className="text-slate-400">{label}</span>

        <span className="font-mono text-slate-300">
          {percentage.toFixed(2)}%
          <span className="ml-1 text-slate-600">
            ({Number(count || 0).toLocaleString('en-US')})
          </span>
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-white/[.055]">
        <div
          className="h-full rounded-full"
          style={{
            width: `${width}%`,
            backgroundColor: color,
          }}
        />
      </div>

    </div>
  );
}


export default function Dashboard() {

  const [refreshKey, setRefreshKey] = useState(0);

  // Backend dashboard
  const dashboard = useApiResource(
    api.dashboard,
    refreshKey
  );

  // Histori harga emas
  const history = useApiResource(
    loadHistory,
    refreshKey
  );

  // Sentimen FinBERT
  const sentimentResource = useApiResource(
    api.sentiment,
    refreshKey
  );


  const data = unwrap(dashboard.data) || {};

  const price = data.price || {};
  const prediction = data.prediction || {};
  const recommendation = data.recommendation || {};
  const diagnostics = data.model_diagnostics || null;
  const sentimentRaw = unwrap(sentimentResource.data) || {};

  const gold = unwrap(history.data) || {};

  const sentimentData = useMemo(
    () => normalizeSentiment(
      sentimentResource.data || data.sentiment
    ),
    [sentimentResource.data, data.sentiment]
  );

  const priceRows = useMemo(
    () => normalizePriceRows(history.data),
    [history.data]
  );


  const latest = priceRows.at(-1);
  const previous = priceRows.at(-2);

  const currentPrice = toNumber(
    price.close ??
    gold.latest_close ??
    latest?.price
  );

  const apiChange = toNumber(
    price.change_1d_percent
  );

  const calculatedChange =
    latest && previous && previous.price !== 0
      ? ((latest.price - previous.price) / previous.price) * 100
      : NaN;

  const change = Number.isFinite(apiChange)
    ? apiChange
    : calculatedChange;

  const predictedPrice = toNumber(
    prediction.predicted_price
  );

  const source = gold.source || 'Gold historical dataset';

  const latestDate =
    gold.latest_date ||
    price.date ||
    latest?.date ||
    '—';


  return (
    <>

      {/* PAGE HEADER */}
      <PageHeader
        eyebrow="Market overview"
        title="Gold market"
        highlight="terminal"
        description="Pemantauan harga historis emas, prediksi model satu langkah, dan sentimen berita ekonomi dalam satu workspace."
        actions={
          <button
            onClick={() => setRefreshKey(value => value + 1)}
            className="action-button"
          >
            <RefreshCw size={13} />
            Refresh data
          </button>
        }
      />


      {/* MAIN MARKET PANEL */}
      <div className="mb-4 grid gap-3 xl:grid-cols-[1.55fr_.85fr]">


        {/* GOLD PRICE */}
        <section className="quote-terminal relative overflow-hidden rounded-xl border border-[#d8b45c]/20 bg-[linear-gradient(120deg,#171b1d_0%,#11171b_56%,#17150f_100%)] p-5 sm:p-6">

          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[#d8b45c]/[.075] blur-[75px]" />

          <div className="relative">

            <div className="flex flex-wrap items-center gap-2">

              <span className="text-[9px] font-extrabold uppercase tracking-[.2em] text-[#d7b85f]">
                Gold futures
              </span>

              <span className="rounded border border-white/[.09] px-2 py-0.5 font-mono text-[8px] text-slate-500">
                GC=F
              </span>

              <span className="text-[8px] text-slate-600">
                COMEX · USD / troy ounce
              </span>

            </div>


            {history.loading ? (
              <p className="mt-4 text-3xl font-semibold text-slate-500">
                Loading...
              </p>
            ) : (

              <p className="mt-4 font-mono text-[clamp(2.1rem,5vw,3.5rem)] font-semibold leading-none tracking-[-.06em] text-white">

                {Number.isFinite(currentPrice)
                  ? `$${formatUSD(currentPrice)}`
                  : '—'}

              </p>

            )}


            <div className="mt-4 flex flex-wrap items-center gap-2">

              <StatusPill online={Boolean(latest)}>
                {latest
                  ? 'Historical data connected'
                  : 'Waiting for historical data'}
              </StatusPill>

              <span className="text-[9px] text-slate-500">
                Last dataset date: {latestDate}
              </span>

            </div>


            <div className="mt-6 grid grid-cols-2 gap-2 sm:max-w-[460px]">

              <div className="rounded-lg border border-white/[.075] bg-black/20 p-3.5">

                <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-[.15em] text-slate-500">

                  <span>Historical change</span>

                  {Number.isFinite(change) && change >= 0
                    ? <ArrowUpRight size={13} className="text-emerald-300" />
                    : <ArrowDownRight size={13} className="text-rose-300" />
                  }

                </div>

                <p className={`mt-2 font-mono text-xl font-semibold ${
                  Number.isFinite(change)
                    ? change >= 0
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                    : 'text-slate-300'
                }`}>

                  {Number.isFinite(change)
                    ? `${change.toFixed(2)}%`
                    : '—'}

                </p>

                <p className="mt-1 text-[8px] text-slate-600">
                  Close-to-close
                </p>

              </div>


              <div className="rounded-lg border border-white/[.075] bg-black/20 p-3.5">

                <div className="flex items-center justify-between text-[8px] font-bold uppercase tracking-[.15em] text-slate-500">

                  <span>Data source</span>

                  <Database size={12} className="text-[#d8b45c]" />

                </div>

                <p className="mt-2 break-all text-[10px] font-semibold text-slate-200">
                  {source}
                </p>

                <p className="mt-1 text-[8px] text-slate-600">
                  Historical data · Not live
                </p>

              </div>

            </div>

          </div>

        </section>


        {/* MODEL OUTPUT */}
        <section className="flex flex-col justify-between rounded-xl border border-white/[.075] bg-[#0f151a] p-5 sm:p-6">

          <div className="flex items-center justify-between">

            <div>
              <p className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
                XGBoost model output
              </p>

              <p className="mt-1 text-[9px] text-slate-600">
                One-step ahead prediction
              </p>
            </div>

            <span className="grid h-9 w-9 place-items-center rounded-lg border border-[#d8b45c]/20 bg-[#d8b45c]/[.06] text-[#d8b45c]">
              <Gauge size={17} />
            </span>

          </div>


          <div className="my-5">

            {Number.isFinite(predictedPrice) ? (

              <>
                <p className="font-mono text-3xl font-semibold text-white">
                  ${formatUSD(predictedPrice)}
                </p>

                <p className="mt-2 text-[9px] text-slate-500">
                  Predicted next close · One trading step
                  {Number.isFinite(Number(prediction.predicted_change_percent))
                    ? ` · ${signedPercent(prediction.predicted_change_percent)}`
                    : ''}
                </p>

                <p className="mt-1 text-[9px] text-slate-600">
                  Model date: {prediction.as_of_date || '—'}
                </p>
              </>

            ) : (

              <>
                <span className="inline-flex rounded-lg border border-amber-300/20 bg-amber-300/[.06] px-4 py-3 font-mono text-sm font-bold text-amber-200">
                  NOT AVAILABLE
                </span>

                <p className="mt-3 text-[10px] leading-5 text-slate-400">
                  Prediksi belum tersedia dari endpoint. Periksa model
                  dan konfigurasi inferensi.
                </p>
              </>

            )}

          </div>


          <div className="flex items-center justify-between border-t border-white/[.06] pt-3 text-[9px] text-slate-500">

            <span className="inline-flex items-center gap-1.5">
              <TrendingUp size={11} className="text-[#d8b45c]" />
              XGBoost return model
            </span>

            <span>
              {prediction.horizon_trading_days || '—'} step
            </span>

          </div>

        </section>

      </div>


      {/* DATA SUMMARY */}
      <div className="mb-2 flex items-center justify-between">

        <h2 className="text-[9px] font-extrabold uppercase tracking-[.2em] text-slate-500">
          Market data coverage
        </h2>

        <span className="text-[8px] text-slate-700">
          Real backend response
        </span>

      </div>


      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">

        <MetricCard
          label="Historical gold records"
          value={Number(
            gold.total_records || priceRows.length || 0
          ).toLocaleString('en-US')}
          note={`Source: ${source}`}
          icon={TrendingUp}
          accent="gold"
        />

        <MetricCard
          label="Sentiment news archive"
          value={sentimentData.total.toLocaleString('en-US')}
          note="Total classified news records"
          icon={Newspaper}
          accent="blue"
        />

        <MetricCard
          label="Last historical date"
          value={latestDate}
          note="Latest available record in gold dataset"
          icon={Activity}
          accent="green"
        />

      </div>


      {/* GOLD CHART */}
      <div className="mb-4">

        {history.loading ? (

          <Panel
            title="Price action · GC=F"
            subtitle="Loading historical gold data"
          >
            <LoadingState label="Fetching gold dataset" />
          </Panel>

        ) : history.error ? (

          <Panel title="Price action · GC=F">

            <EmptyState
              title="Price history unavailable"
              description={history.error.message}
              error
            />

          </Panel>

        ) : priceRows.length > 1 ? (

          <ChartPanel
            title="Price action · GC=F"
            subtitle="Historical close price. Gunakan filter periode, zoom, dan pengaturan skala Y."
            rows={priceRows}
            datasets={[
              {
                key: 'price',
                label: 'Gold close price (USD)',
                color: '#e7bd58',
                fill: true,
              },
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


      {/* LOWER PANELS */}
      <div className="grid gap-3 xl:grid-cols-[1.15fr_.85fr]">


        <Panel
          title="Trading signal status"
          subtitle="Indikasi BUY / HOLD / SELL dari ambang prediksi dan penyaring sentimen 30 hari."
          action={
            <span className="rounded-md border border-white/[.08] px-2 py-1 text-[8px] font-mono text-slate-400">
              RULE-BASED
            </span>
          }
        >
          {dashboard.loading ? (
            <LoadingState label="Menghitung indikasi" />
          ) : (
            <SignalBody
              recommendation={recommendation}
              diagnostics={diagnostics}
            />
          )}
        </Panel>


        <Panel
          title="Sentiment distribution"
          subtitle="Berita Fed/FOMC, CPI, dan NFP yang dinilai FinBERT."
          action={
            <span className="rounded-md border border-white/[.08] px-2 py-1 text-[8px] font-mono text-slate-500">
              FINBERT
            </span>
          }
        >

          {sentimentResource.loading ? (

            <LoadingState label="Loading sentiment archive" />

          ) : sentimentResource.error ? (

            <EmptyState
              title="Sentiment unavailable"
              description={sentimentResource.error.message}
              error
            />

          ) : (

            <div className="grid gap-4">

              <div>
                <p className="font-mono text-2xl font-semibold text-white">
                  {sentimentData.total.toLocaleString('en-US')}
                </p>

                <p className="mt-1 text-[8px] uppercase tracking-wider text-slate-600">
                  Classified news records
                  {sentimentRaw.period_start
                    ? ` · ${sentimentRaw.period_start} s/d ${sentimentRaw.period_end}`
                    : ''}
                </p>
              </div>


              <SentimentBar
                label="Positive"
                value={sentimentData.percent.positive}
                count={sentimentData.counts.positive}
                color="#56c9a2"
              />

              <SentimentBar
                label="Neutral"
                value={sentimentData.percent.neutral}
                count={sentimentData.counts.neutral}
                color="#78aef5"
              />

              <SentimentBar
                label="Negative"
                value={sentimentData.percent.negative}
                count={sentimentData.counts.negative}
                color="#ee777d"
              />


              <p className="border-t border-white/[.06] pt-3 text-[8px] leading-5 text-slate-600">
                Sentimen merupakan informasi pendukung analisis pasar,
                bukan sinyal transaksi mandiri.
              </p>

            </div>

          )}

        </Panel>

      </div>


      {dashboard.error && (
        <div className="mt-4">
          <EmptyState
            title="Dashboard API error"
            description={dashboard.error.message}
            error
          />
        </div>
      )}

    </>
  );
} 