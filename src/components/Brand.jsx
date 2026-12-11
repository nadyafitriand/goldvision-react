import { Link } from 'react-router-dom';

export default function Brand({ compact = false, to = '/' }) {
  return (
    <Link to={to} className="group flex items-center gap-3 no-underline">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#d5ad50]/45 bg-[#d5ad50]/10 text-lg font-black text-[#edc967] shadow-[0_0_24px_rgba(219,174,73,.10)]">G</span>
      {!compact && <span className="min-w-0 leading-none">
        <span className="block text-[15px] font-extrabold tracking-[.12em] text-white">GOLD<span className="text-[#e7bd58]">VISION</span></span>
        <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[.25em] text-slate-500">Intelligence Platform</span>
      </span>}
    </Link>
  );
}
