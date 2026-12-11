import { useMemo } from 'react';
import { Activity, MessageCircle, TrendingDown, TrendingUp } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import ChartPanel from '../components/ChartPanel';
import Panel from '../components/Panel';
import { EmptyState, LoadingState } from '../components/EmptyState';
import useApiResource from '../hooks/useApiResource';
import { api, normalizeSentiment, normalizeSentimentWindow, unwrap } from '../lib/api';

export default function Sentiment() {
  const resource = useApiResource(api.sentiment);
  const sentiment = useMemo(() => normalizeSentiment(resource.data), [resource.data]);
  const window30 = useMemo(() => normalizeSentimentWindow(resource.data), [resource.data]);
  const raw = unwrap(resource.data) || {};
  const summary = raw.summary || {};
  const rows = sentiment.trend;
  const number = (value) => Number.isFinite(value) ? `${value.toFixed(2)}%` : '—';

  return <>
    <PageHeader eyebrow="Natural language processing" title="Analisis" highlight="Sentimen" description="FinBERT mengklasifikasikan berita ekonomi menjadi sentimen positif, netral, dan negatif sebagai konteks pendukung analisis pasar." />
    {resource.loading ? <LoadingState label="Mengambil ringkasan sentimen FinBERT" /> : <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard label="Sentimen positif" value={number(sentiment.percent.positive)} note={`${sentiment.counts.positive.toLocaleString('id-ID')} berita`} icon={TrendingUp} accent="green" />
        <MetricCard label="Sentimen netral" value={number(sentiment.percent.neutral)} note={`${sentiment.counts.neutral.toLocaleString('id-ID')} berita`} icon={MessageCircle} accent="blue" />
        <MetricCard label="Sentimen negatif" value={number(sentiment.percent.negative)} note={`${sentiment.counts.negative.toLocaleString('id-ID')} berita`} icon={TrendingDown} accent="red" />
      </div>

      {/* JENDELA 30 HARI YANG DIPAKAI PENAHAN SINYAL */}
      <Panel
        title="Sentimen 30 hari sebelum tanggal acuan"
        subtitle="Jendela yang dipakai penahan sinyal BUY/HOLD/SELL, dihitung relatif terhadap tanggal penutupan terakhir."
        action={
          <span className="rounded-md border border-white/[.08] bg-white/[.03] px-2 py-1 text-[8px] font-mono uppercase tracking-wider text-slate-400">
            {window30.mulai && window30.selesai ? `${window30.mulai} — ${window30.selesai}` : 'Jendela 30 hari'}
          </span>
        }
      >
        <div className="grid gap-3 sm:grid-cols-4">
          <MetricCard
            label="Jumlah berita"
            value={(window30.total || 0).toLocaleString('id-ID')}
            note="Berita dalam jendela 30 hari"
            icon={Activity}
            accent="gold"
          />
          <MetricCard
            label="Positif"
            value={number(window30.percent.positive)}
            note={`${window30.counts.positive.toLocaleString('id-ID')} berita`}
            icon={TrendingUp}
            accent="green"
          />
          <MetricCard
            label="Netral"
            value={number(window30.percent.neutral)}
            note={`${window30.counts.neutral.toLocaleString('id-ID')} berita`}
            icon={MessageCircle}
            accent="blue"
          />
          <MetricCard
            label="Negatif"
            value={number(window30.percent.negative)}
            note={`${window30.counts.negative.toLocaleString('id-ID')} berita`}
            icon={TrendingDown}
            accent="red"
          />
        </div>
        <p className="mt-4 border-t border-white/[.06] pt-4 text-[10px] leading-6 text-slate-500">
          Penahan sentimen hanya berlaku pada satu aturan: BUY menjadi HOLD bila berita
          negatif minimal 50%, SELL menjadi HOLD bila berita positif minimal 50%. Sentimen
          tidak menjadi fitur model prediksi harga.
          {window30.data_terakhir ? ` Data berita terakhir dalam jendela: ${window30.data_terakhir}.` : ''}
        </p>
      </Panel>

      <div className="mt-5">{rows.length > 1 ? <ChartPanel title="Tren harian sentimen" subtitle="Jumlah berita positif, netral, dan negatif per hari. Grafik bertumpuk dapat difilter berdasarkan rentang waktu." rows={rows} datasets={[{ key: 'positive', label: 'Positif', color: '#56c9a2' }, { key: 'neutral', label: 'Netral', color: '#78aef5' }, { key: 'negative', label: 'Negatif', color: '#ee777d' }]} type="bar" stacked height={350} /> : <Panel title="Tren harian sentimen"><EmptyState title="Tren sentimen belum tersedia" description={resource.error?.message || 'Pastikan endpoint /api/sentiment mengirim summary dan trend.'} error={Boolean(resource.error)} /></Panel>}</div>
      <Panel title="Cakupan analisis" subtitle="Informasi ringkasan dari respons backend.">
        <div className="grid gap-4 sm:grid-cols-3"><div><p className="text-[10px] uppercase tracking-wider text-slate-500">Total berita dinilai</p><p className="mt-2 font-mono text-2xl font-semibold text-white">{(sentiment.total || Number(summary.total) || 0).toLocaleString('id-ID')}</p><p className="mt-1 text-[9px] text-slate-600">Arsip keseluruhan, bukan jendela 30 hari.</p></div><div><p className="text-[10px] uppercase tracking-wider text-slate-500">Periode awal</p><p className="mt-2 text-sm font-medium text-slate-200">{rows[0]?.date || '—'}</p></div><div><p className="text-[10px] uppercase tracking-wider text-slate-500">Periode akhir</p><p className="mt-2 text-sm font-medium text-slate-200">{rows.at(-1)?.date || '—'}</p></div></div>
        <p className="mt-5 border-t border-white/[.06] pt-4 text-xs leading-6 text-slate-500">Sentimen berita digunakan sebagai informasi pendukung. Persentase agregat seluruh arsip tidak otomatis menggambarkan sentimen pada jendela 30 hari yang dipakai dalam pembentukan sinyal.</p>
      </Panel>
    </>}
  </>;
}
