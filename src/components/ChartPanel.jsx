import { useMemo, useRef, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { Maximize2, Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import Panel from './Panel';
import { chartColors } from '../lib/chart';

const RANGES = [
  { label: '1B', days: 30 },
  { label: '3B', days: 90 },
  { label: '6B', days: 180 },
  { label: '1T', days: 365 },
  { label: 'Semua', days: null },
];

function dateValue(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

export default function ChartPanel({
  title,
  subtitle,
  rows = [],
  datasets = [],
  type = 'line',
  height = 310,
  money = false,
  stacked = false,
  showRange = true,
}) {
  const chartRef = useRef(null);
  const [range, setRange] = useState('1T');
  const [scale, setScale] = useState('auto');
  const [manualMin, setManualMin] = useState('');
  const [manualMax, setManualMax] = useState('');
  const [showScale, setShowScale] = useState(false);

  const filteredRows = useMemo(() => {
    const selection = RANGES.find((item) => item.label === range);
    if (!selection || !selection.days || rows.length === 0) return rows;
    const latest = rows.reduce((max, row) => Math.max(max, dateValue(row.date) || 0), 0);
    if (!latest) return rows.slice(-Math.max(30, selection.days));
    const threshold = latest - selection.days * 24 * 60 * 60 * 1000;
    return rows.filter((row) => (dateValue(row.date) || 0) >= threshold);
  }, [rows, range]);

  const chartData = useMemo(() => ({
    labels: filteredRows.map((row) => row.date),
    datasets: datasets.map((dataset) => ({
      label: dataset.label,
      data: filteredRows.map((row) => Number.isFinite(Number(row[dataset.key])) ? Number(row[dataset.key]) : null),
      borderColor: dataset.color,
      backgroundColor: dataset.fill ? `${dataset.color}18` : dataset.background || dataset.color,
      borderWidth: type === 'bar' ? 0 : 2,
      pointRadius: 0,
      pointHoverRadius: 4,
      tension: 0.22,
      fill: Boolean(dataset.fill),
      borderDash: dataset.dash || [],
      stack: stacked ? 'sentiment' : undefined,
      borderRadius: type === 'bar' ? 3 : 0,
      maxBarThickness: type === 'bar' ? 12 : undefined,
    })),
  }), [filteredRows, datasets, type, stacked]);

  const scaleBounds = useMemo(() => {
    if (scale === 'zero') return { min: 0 };
    if (scale === 'manual') {
      const min = manualMin.trim() === '' ? undefined : Number(manualMin);
      const max = manualMax.trim() === '' ? undefined : Number(manualMax);
      return {
        min: Number.isFinite(min) ? min : undefined,
        max: Number.isFinite(max) ? max : undefined,
      };
    }
    return {};
  }, [scale, manualMin, manualMax]);

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    normalized: true,
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 3, right: 6, bottom: 0, left: 0 } },
    plugins: {
      legend: {
        display: true,
        position: 'top',
        align: 'start',
        labels: { color: '#a3acb8', usePointStyle: true, pointStyle: 'line', boxWidth: 18, boxHeight: 6, padding: 18, font: { size: 11 } },
      },
      tooltip: {
        backgroundColor: '#171c23',
        borderColor: 'rgba(255,255,255,.1)',
        borderWidth: 1,
        padding: 11,
        titleColor: '#f4f5f6',
        bodyColor: '#c4ccd5',
        displayColors: true,
        callbacks: money ? { label: (context) => ` ${context.dataset.label}: $${Number(context.parsed.y).toLocaleString('en-US', { maximumFractionDigits: 2 })}` } : {},
      },
      zoom: {
        limits: { x: { min: 'original', max: 'original' } },
        pan: { enabled: true, mode: 'x', modifierKey: 'ctrl' },
        zoom: {
          wheel: { enabled: true, speed: 0.08 },
          pinch: { enabled: true },
          drag: { enabled: true, modifierKey: 'shift', backgroundColor: 'rgba(231,189,88,.12)', borderColor: 'rgba(231,189,88,.6)', borderWidth: 1 },
          mode: 'x',
        },
      },
    },
    scales: {
      x: {
        stacked,
        grid: { display: false },
        border: { display: false },
        ticks: { color: '#7f8996', maxTicksLimit: 8, maxRotation: 0, autoSkip: true, font: { size: 10 } },
      },
      y: {
        stacked,
        ...scaleBounds,
        grid: { color: chartColors.grid },
        border: { display: false, dash: [3, 4] },
        ticks: {
          color: '#7f8996',
          maxTicksLimit: 6,
          font: { size: 10 },
          callback: (value) => money ? `$${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}` : Number(value).toLocaleString('id-ID'),
        },
      },
    },
  }), [money, stacked, scaleBounds]);

  const zoomBy = (factor) => chartRef.current?.zoom(factor);
  const resetZoom = () => chartRef.current?.resetZoom();

  return (
    <Panel title={title} subtitle={subtitle} className="overflow-hidden">
      <div className="mb-4 flex flex-col gap-3 border-b border-white/[.055] pb-3 lg:flex-row lg:items-center lg:justify-between">
        {showRange ? <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#0b0e12] p-1">
          {RANGES.map((item) => <button key={item.label} onClick={() => { setRange(item.label); resetZoom(); }} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors ${range === item.label ? 'bg-[#e2ba58] text-[#17140b]' : 'text-slate-400 hover:bg-white/[.06] hover:text-white'}`}>{item.label}</button>)}
        </div> : <span className="text-[11px] text-slate-500">Data: {filteredRows.length.toLocaleString('id-ID')} titik</span>}
        <div className="flex flex-wrap items-center gap-1.5">
          <button title="Perkecil" onClick={() => zoomBy(0.8)} className="chart-tool"><Minus size={14} /></button>
          <button title="Perbesar" onClick={() => zoomBy(1.25)} className="chart-tool"><Plus size={14} /></button>
          <button title="Reset zoom" onClick={resetZoom} className="chart-tool"><RotateCcw size={14} /></button>
          <button title="Pengaturan skala" onClick={() => setShowScale((value) => !value)} className={`chart-tool ${showScale ? 'chart-tool-active' : ''}`}><SlidersHorizontal size={14} /><span className="hidden sm:inline">Skala</span></button>
        </div>
      </div>
      {showScale && <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-white/[.07] bg-[#0b0e12] p-3">
        <label className="grid gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Mode skala Y
          <select value={scale} onChange={(event) => setScale(event.target.value)} className="control-select min-w-32 normal-case tracking-normal">
            <option value="auto">Otomatis</option><option value="zero">Mulai dari 0</option><option value="manual">Manual</option>
          </select>
        </label>
        {scale === 'manual' && <>
          <label className="grid gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Minimum
            <input type="number" value={manualMin} onChange={(event) => setManualMin(event.target.value)} placeholder="Auto" className="control-input w-28 normal-case tracking-normal" />
          </label>
          <label className="grid gap-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Maksimum
            <input type="number" value={manualMax} onChange={(event) => setManualMax(event.target.value)} placeholder="Auto" className="control-input w-28 normal-case tracking-normal" />
          </label>
        </>}
        <p className="pb-2 text-[10px] text-slate-500">Shift + drag untuk zoom area · Ctrl + drag untuk geser · scroll di grafik untuk zoom</p>
      </div>}
      <div className="relative w-full" style={{ height }}>
        {filteredRows.length > 1 ? (type === 'bar' ? <Bar ref={chartRef} data={chartData} options={options} /> : <Line ref={chartRef} data={chartData} options={options} />) : <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-slate-500">Data grafik belum cukup untuk ditampilkan.</div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-600"><span><Maximize2 size={11} className="mr-1 inline" />Gunakan kontrol untuk memperbesar, menggeser, dan mengatur skala</span><span>{filteredRows.length.toLocaleString('id-ID')} titik data ditampilkan</span></div>
    </Panel>
  );
}
