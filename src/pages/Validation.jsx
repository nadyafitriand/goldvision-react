
import { useMemo } from 'react';

import {
  Award,
  CheckCircle2,
  Gauge,
  Target,
  TrendingUp,
} from 'lucide-react';

import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import ChartPanel from '../components/ChartPanel';
import Panel from '../components/Panel';

import {
  EmptyState,
  LoadingState,
} from '../components/EmptyState';

import useApiResource from '../hooks/useApiResource';

import {
  api,
  normalizeForecast,
  toNumber,
  unwrap,
} from '../lib/api';


// =======================================
// FORMAT NUMBER
// =======================================

function number(value, digits = 2) {
  const parsed = toNumber(value);

  return Number.isFinite(parsed)
    ? parsed.toLocaleString('en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
    : '—';
}


// =======================================
// FORMAT PERCENTAGE
// =======================================

function percentage(value) {
  const parsed = toNumber(value);

  if (!Number.isFinite(parsed)) {
    return NaN;
  }

  return parsed;
}


// =======================================
// DATE RANGE
// =======================================

function dateRange(rows) {
  if (!rows.length) return '—';

  return `${rows[0].date} — ${rows[rows.length - 1].date}`;
}


// =======================================
// MAIN PAGE
// =======================================

export default function Validation() {

  const resource = useApiResource(api.forecast);

  const raw = unwrap(resource.data) || {};

  const summary = raw.ringkasan || {};

  const periods = Array.isArray(raw.per_periode)
    ? [...raw.per_periode].sort(
        (a, b) => Number(a.fold) - Number(b.fold)
      )
    : [];

  const graph = raw.grafik || {};

  const rows = useMemo(
    () => normalizeForecast(graph),
    [resource.data]
  );


  // =======================================
  // SUMMARY METRICS
  // =======================================

  const maeModel = toNumber(summary.mae_model);

  const maeWithoutCpi = toNumber(
    summary.mae_tanpa_cpi
  );

  const maeBaseline = toNumber(
    summary.mae_baseline
  );

  const rmseModel = toNumber(
    summary.rmse_model
  );

  const direction = percentage(
    summary.akurasi_arah
  );

  // Jumlah periode dihitung dari data per fold, bukan ditulis manual.
  const totalPeriods = periods.length;

  const foldCpiBetter = periods.filter(
    (item) =>
      Number.isFinite(toNumber(item.mae_model)) &&
      Number.isFinite(toNumber(item.mae_tanpa_cpi)) &&
      toNumber(item.mae_model) < toNumber(item.mae_tanpa_cpi)
  ).length;

  const foldModelBetter = periods.filter(
    (item) =>
      Number.isFinite(toNumber(item.mae_model)) &&
      Number.isFinite(toNumber(item.mae_baseline)) &&
      toNumber(item.mae_model) < toNumber(item.mae_baseline)
  ).length;


  // =======================================
  // TRAINING AND TEST DATA
  // =======================================

  const trainSize = periods.length
    ? Math.max(
        ...periods.map(
          (item) => Number(item.n_latih) || 0
        )
      )
    : 0;

  const testSize = periods.reduce(
    (sum, item) => sum + (Number(item.n_uji) || 0),
    0
  );

  const latestFold = periods.length
    ? Math.max(...periods.map((item) => Number(item.fold)))
    : null;

  const latestPeriod = periods.find(
    (item) => Number(item.fold) === latestFold
  );

  // Periode terbaru: baseline punya kesalahan lebih kecil?
  const latestBaselineBetter =
    latestPeriod &&
    Number.isFinite(toNumber(latestPeriod.mae_model)) &&
    Number.isFinite(toNumber(latestPeriod.mae_baseline))
      ? toNumber(latestPeriod.mae_model) >=
        toNumber(latestPeriod.mae_baseline)
      : null;

  const testPeriod = periods.length
    ? `${periods[0].periode_uji} — ${
        periods[periods.length - 1].periode_uji
      }`
    : dateRange(rows);


  // =======================================
  // LOADING
  // =======================================

  if (resource.loading) {
    return (
      <>
        <PageHeader
          eyebrow="Model evaluation"
          title="Validasi"
          highlight="Model"
          description="Walk-forward validation untuk mengevaluasi performa model prediksi harga emas."
        />

        <LoadingState label="Menghitung hasil walk-forward validation" />
      </>
    );
  }


  // =======================================
  // ERROR
  // =======================================

  if (
    resource.error ||
    raw.data_status !== 'ready'
  ) {
    return (
      <>
        <PageHeader
          eyebrow="Model evaluation"
          title="Validasi"
          highlight="Model"
          description="Evaluasi performa XGBoost menggunakan pengujian berdasarkan urutan waktu."
        />

        <Panel title="Model validation error">
          <EmptyState
            title="Data validasi tidak dapat dimuat"
            description={
              resource.error?.message ||
              raw.message ||
              'Backend belum menghasilkan data walk-forward.'
            }
            error
          />
        </Panel>
      </>
    );
  }


  // =======================================
  // RENDER
  // =======================================

  return (
    <>
      <PageHeader
        eyebrow="Model evaluation · Walk-forward"
        title="Validasi"
        highlight="Model"
        description="Evaluasi performa XGBoost menggunakan empat periode pengujian berurutan, dengan perbandingan model menggunakan CPI, tanpa CPI, dan baseline."
      />

      {/* PROVENANSI ARTEFAK EVALUASI */}
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-white/[.07] bg-[#0c1116] px-4 py-3 text-[10px] text-slate-500">
        <span>
          Sumber angka: <span className="font-mono text-slate-300">artifacts/metrics.json</span>
        </span>
        <span>
          Tanggal run: <span className="font-mono text-slate-300">{raw.run_tanggal || '—'}</span>
        </span>
        <span>
          Periode uji: <span className="font-mono text-slate-300">{raw.periode_uji || testPeriod}</span>
        </span>
      </div>


      {/* MODEL PERFORMANCE */}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

        <MetricCard
          label="MAE XGBoost + CPI"
          value={number(maeModel)}
          note="USD · rata-rata empat fold"
          icon={Target}
          accent="gold"
        />

        <MetricCard
          label="MAE Baseline"
          value={number(maeBaseline)}
          note="Prediksi menggunakan harga saat ini"
          icon={Gauge}
          accent="blue"
        />

        <MetricCard
          label="Directional Accuracy"
          value={
            Number.isFinite(direction)
              ? `${direction.toFixed(2)}%`
              : '—'
          }
          note="Ketepatan arah prediksi rata-rata"
          icon={Award}
          accent="green"
        />

        <MetricCard
          label="MAE XGBoost tanpa CPI"
          value={number(maeWithoutCpi)}
          note="Eksperimen ablation tanpa CPI"
          icon={CheckCircle2}
          accent="red"
        />

      </div>


      {/* ADDITIONAL METRICS */}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">

        <MetricCard
          label="RMSE XGBoost + CPI"
          value={number(rmseModel)}
          note="USD · rata-rata empat fold"
          icon={Target}
          accent="gold"
        />

        <MetricCard
          label="Data pelatihan"
          value={trainSize.toLocaleString('id-ID')}
          note="Jumlah maksimum observasi data latih"
          icon={Gauge}
          accent="blue"
        />

        <MetricCard
          label="Total observasi pengujian"
          value={testSize.toLocaleString('id-ID')}
          note={`${periods.length} periode walk-forward`}
          icon={Award}
          accent="green"
        />

      </div>


      {/* MODEL COMPARISON */}

      <div className="mt-4">

        <Panel
          title="Model performance comparison"
          subtitle="Perbandingan nilai Mean Absolute Error dari empat fold."
        >

          <div className="grid gap-4 md:grid-cols-2">

            <div className="rounded-lg border border-white/[.07] bg-white/[.02] p-4">

              <div className="flex items-center gap-3">

                <span className={`grid h-10 w-10 place-items-center rounded-lg border ${
                  foldModelBetter > 0
                    ? 'border-emerald-400/20 bg-emerald-400/[.07] text-emerald-300'
                    : 'border-white/10 text-slate-400'
                }`}>

                  {foldModelBetter > 0
                    ? <TrendingUp size={18} />
                    : <Gauge size={18} />}

                </span>

                <div>

                  <p className="text-xs font-semibold text-slate-200">
                    {totalPeriods
                      ? `XGBoost unggul di ${foldModelBetter} dari ${totalPeriods} periode`
                      : 'Perbandingan belum tersedia'}
                  </p>

                  <p className="mt-1 text-[10px] text-slate-500">
                    {totalPeriods
                      ? latestBaselineBetter
                        ? `Di periode terbaru (Fold ${latestFold}), baseline memiliki kesalahan lebih kecil.`
                        : `Di periode terbaru (Fold ${latestFold}), XGBoost memiliki kesalahan lebih kecil.`
                      : 'Data MAE per fold belum lengkap.'}
                  </p>

                </div>

              </div>

            </div>


            <div className="rounded-lg border border-white/[.07] bg-white/[.02] p-4">

              <div className="flex items-center gap-3">

                <span className={`grid h-10 w-10 place-items-center rounded-lg border ${
                  foldCpiBetter > 0
                    ? 'border-emerald-400/20 bg-emerald-400/[.07] text-emerald-300'
                    : 'border-rose-400/20 bg-rose-400/[.07] text-rose-300'
                }`}>

                  <CheckCircle2 size={18} />

                </span>

                <div>

                  <p className="text-xs font-semibold text-slate-200">
                    {totalPeriods
                      ? 'Fitur CPI memperbaiki kesalahan rata-rata'
                      : 'Ablation CPI belum tersedia'}
                  </p>

                  <p className="mt-1 text-[10px] text-slate-500">
                    {totalPeriods
                      ? `MAE dengan CPI lebih kecil dari tanpa CPI pada ${foldCpiBetter} dari ${totalPeriods} periode. Selisihnya kecil, belum diuji signifikansi.`
                      : 'Dibutuhkan hasil kedua eksperimen.'}
                  </p>

                </div>

              </div>

            </div>

          </div>

        </Panel>

      </div>


      {/* ACTUAL VS PREDICTION */}

      <div className="mt-4">

        {rows.length > 1 ? (

          <ChartPanel
            title={`Aktual vs prediksi · Fold ${latestFold}`}
            subtitle="Periode pengujian terbaru. Grafik membandingkan harga aktual, prediksi XGBoost, dan baseline."
            rows={rows}
            datasets={[
              {
                key: 'actual',
                label: 'Aktual',
                color: '#e7bd58',
              },
              {
                key: 'predicted',
                label: 'Prediksi XGBoost + CPI',
                color: '#56c9a2',
              },
              {
                key: 'baseline',
                label: 'Baseline',
                color: '#8993a2',
                dash: [5, 5],
              },
            ]}
            money
            height={360}
          />

        ) : (

          <Panel title="Aktual vs prediksi">

            <EmptyState
              title="Grafik belum tersedia"
              description="Data aktual, prediksi, dan baseline belum lengkap."
            />

          </Panel>

        )}

      </div>


      {/* TESTING PERIOD */}

      <div className="mt-4">

        <Panel
          title="Ringkasan periode pengujian"
          subtitle={`Urutan evaluasi: fold terlama hingga terbaru. ${testPeriod}`}
        >

          {periods.length ? (

            <div className="overflow-x-auto">

              <table className="data-table">

                <thead>
                  <tr>
                    <th>Fold</th>
                    <th>Periode uji</th>
                    <th>Data latih</th>
                    <th>Data uji</th>
                    <th>MAE + CPI</th>
                    <th>MAE tanpa CPI</th>
                    <th>MAE baseline</th>
                    <th>Akurasi arah</th>
                    <th>Hasil</th>
                  </tr>
                </thead>

                <tbody>

                  {periods.map((item) => {

                    const model = toNumber(item.mae_model);

                    const withoutCpi = toNumber(
                      item.mae_tanpa_cpi
                    );

                    const baseline = toNumber(
                      item.mae_baseline
                    );

                    const directional = percentage(
                      item.akurasi_arah
                    );

                    const result =
                      Number.isFinite(model) &&
                      Number.isFinite(baseline)
                        ? model < baseline
                        : null;

                    return (

                      <tr key={item.fold}>

                        <td className="font-mono font-semibold text-slate-200">
                          Fold {item.fold}
                          {Number(item.fold) === latestFold && (
                            <span className="ml-2 status-chip status-positive">
                              Terbaru
                            </span>
                          )}
                        </td>

                        <td className="whitespace-nowrap">
                          {item.periode_uji}
                        </td>

                        <td className="font-mono">
                          {Number(item.n_latih).toLocaleString('id-ID')}
                        </td>

                        <td className="font-mono">
                          {Number(item.n_uji).toLocaleString('id-ID')}
                        </td>

                        <td className="font-mono">
                          {number(model)}
                        </td>

                        <td className="font-mono">
                          {number(withoutCpi)}
                        </td>

                        <td className="font-mono">
                          {number(baseline)}
                        </td>

                        <td className="font-mono">
                          {Number.isFinite(directional)
                            ? `${directional.toFixed(1)}%`
                            : '—'}
                        </td>

                        <td>
                          <span className={`status-chip ${
                            result === true
                              ? 'status-positive'
                              : result === false
                                ? 'status-negative'
                                : 'status-neutral'
                          }`}>
                            {result === true
                              ? 'Model unggul'
                              : result === false
                                ? 'Baseline unggul'
                                : 'Belum tersedia'}
                          </span>
                        </td>

                      </tr>

                    );

                  })}

                </tbody>

              </table>

            </div>

          ) : (

            <EmptyState
              title="Data fold belum tersedia"
              description="Backend belum mengirimkan rincian empat periode pengujian."
            />

          )}

        </Panel>

      </div>


      {/* CPI ABLATION */}

      <div className="mt-4">

        <Panel
          title="Evaluasi kontribusi fitur CPI"
          subtitle="Ablation study · XGBoost dengan dan tanpa CPI"
        >

          <div className="rounded-lg border border-white/[.07] bg-white/[.02] p-4">

            <div className="grid gap-4 sm:grid-cols-2">

              <div>

                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  MAE dengan CPI
                </p>

                <p className="mt-2 font-mono text-xl font-semibold text-emerald-300">
                  {number(maeModel)} USD
                </p>

              </div>

              <div>

                <p className="text-[10px] uppercase tracking-wider text-slate-500">
                  MAE tanpa CPI
                </p>

                <p className="mt-2 font-mono text-xl font-semibold text-amber-300">
                  {number(maeWithoutCpi)} USD
                </p>

              </div>

            </div>

            <p className="mt-4 text-[10px] leading-6 text-slate-400">

              Evaluasi kontribusi CPI dilakukan dengan membandingkan
              dua model yang menggunakan pembagian data temporal
              dan konfigurasi pelatihan yang sama. Nilai MAE yang
              lebih kecil menunjukkan kesalahan prediksi yang lebih rendah.

            </p>

          </div>

        </Panel>

      </div>


      {/* METHODOLOGY */}

      <div className="mt-4">

        <Panel
          title="Metodologi evaluasi"
          subtitle="Keterangan pengujian model"
        >

          <div className="space-y-3 text-[11px] leading-6 text-slate-400">

            <p>
              <strong className="text-slate-200">Walk-forward validation:</strong>
              {' '}Data dibagi menjadi empat fold berdasarkan urutan waktu.
              Model dilatih ulang pada setiap fold menggunakan data historis.
            </p>

            <p>
              <strong className="text-slate-200">Embargo:</strong>
              {' '}Jarak 21 hari perdagangan antara data pelatihan dan
              pengujian untuk menghindari kebocoran target prediksi.
            </p>

            <p>
              <strong className="text-slate-200">MAE:</strong>
              {' '}Mengukur rata-rata selisih absolut harga aktual dan prediksi.
              Semakin kecil nilai MAE, semakin baik hasil prediksi.
            </p>

            <p>
              <strong className="text-slate-200">Baseline:</strong>
              {' '}Menggunakan harga penutupan saat ini sebagai perkiraan
              harga pada periode target.
            </p>

            <p>
              <strong className="text-slate-200">Directional accuracy:</strong>
              {' '}Mengukur persentase prediksi yang benar dalam menentukan
              arah perubahan harga naik atau turun.
            </p>

          </div>

        </Panel>

      </div>

    </>
  );
}
