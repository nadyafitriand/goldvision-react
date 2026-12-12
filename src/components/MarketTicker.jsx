import {
  Activity,
  CircleDot,
  RadioTower,
} from 'lucide-react';

export default function MarketTicker({ online = false, marketStatus = null }) {
  const isMarketOpen = marketStatus ? marketStatus.isOpen : true;

  return (
    <div className="market-ticker border-b border-white/[.055] bg-[#0b0f13]">

      <div className="mx-auto flex min-h-11 max-w-[1600px] items-center gap-5 overflow-x-auto px-4 sm:px-7 xl:px-9">

        <div className="flex shrink-0 items-center gap-2 border-r border-white/[.07] pr-5">

          <span className="grid h-6 w-6 place-items-center rounded-md border border-[#d8b45c]/25 bg-[#d8b45c]/[.08] text-[#e8c56c]">
            <Activity size={12} />
          </span>

          <span className="text-[10px] font-bold uppercase tracking-[.15em] text-slate-200">
            Market watch
          </span>

        </div>

        <div className="flex shrink-0 items-center gap-2">

          <span className="font-mono text-[10px] font-bold text-[#e8c56c]">
            GC=F
          </span>

          <span className="text-[10px] text-slate-500">
            Gold Futures
          </span>

          <span className="text-[9px] text-slate-700">
            ·
          </span>

          <span className="text-[10px] text-slate-500">
            USD / troy oz
          </span>

        </div>

        {marketStatus && (
          <div className="flex shrink-0 items-center gap-2 border-l border-white/[.07] pl-5">
            <span className="text-[10px] text-slate-500">
              Sesi pasar
            </span>
            <span className={`inline-flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wider ${
              isMarketOpen ? 'text-emerald-300' : 'text-amber-200'
            }`}>
              <CircleDot size={8} className="fill-current" />
              {marketStatus.shortLabel}
            </span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2 border-l border-white/[.07] pl-5">

          <RadioTower
            size={12}
            className={online ? 'text-emerald-300' : 'text-amber-300'}
          />

          <span className="text-[10px] text-slate-500">
            Data feed
          </span>

          <span className={`inline-flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wider ${
            online ? 'text-emerald-300' : 'text-amber-200'
          }`}>

            <CircleDot size={8} className="fill-current" />

            {online ? 'Connected' : 'Awaiting feed'}

          </span>

        </div>

        <div className="ml-auto hidden shrink-0 items-center gap-2 border-l border-white/[.07] pl-5 md:flex">

          <span className="text-[9px] uppercase tracking-[.16em] text-slate-600">
            Analysis workspace
          </span>

          <span className="h-1 w-1 rounded-full bg-[#d8b45c]" />

          <span className="text-[10px] text-slate-500">
            XGBoost · FinBERT
          </span>

        </div>

      </div>

    </div>
  );
}