import { Activity, AlertCircle, Database } from 'lucide-react';

export function EmptyState({ title = 'Data belum tersedia', description = 'Pastikan backend GoldVision sudah berjalan dan endpoint mengembalikan JSON.' , error = false }) {
  const Icon = error ? AlertCircle : Database;
  return (
    <div className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-white/[.015] px-6 py-10 text-center">
      <span className="mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-white/[.045] text-slate-400"><Icon size={19} /></span>
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      <p className="mt-2 max-w-lg text-xs leading-5 text-slate-500">{description}</p>
    </div>
  );
}

export function LoadingState({ label = 'Mengambil data…' }) {
  return <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-xs text-slate-500"><Activity size={20} className="animate-pulse text-[#d6b355]" />{label}</div>;
}
