import { CircleDot } from 'lucide-react';

export default function StatusPill({ online, children }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium ${online ? 'border-emerald-400/20 bg-emerald-400/[.07] text-emerald-300' : 'border-amber-300/20 bg-amber-300/[.06] text-amber-200'}`}>
      <CircleDot size={11} className={online ? 'fill-emerald-300' : 'fill-amber-200'} />{children}
    </span>
  );
}
