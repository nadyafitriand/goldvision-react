import { Activity } from 'lucide-react';

export default function PageHeader({
  eyebrow,
  title,
  highlight,
  description,
  actions,
}) {

  return (

    <div className="terminal-page-header mb-5 flex flex-col justify-between gap-4 border-b border-white/[.07] pb-5 xl:flex-row xl:items-end">

      <div className="max-w-3xl">

        <div className="mb-2 flex flex-wrap items-center gap-2">

          <span className="inline-flex items-center gap-1.5 text-[8px] font-extrabold uppercase tracking-[.22em] text-[#c8a44b]">

            <Activity size={11} />

            {eyebrow || 'Market workspace'}

          </span>

          <span className="text-[8px] text-slate-700">
            /
          </span>

          <span className="font-mono text-[8px] text-slate-600">
            GC=F · USD
          </span>

        </div>

        <h1 className="text-2xl font-semibold tracking-[-.045em] text-white sm:text-3xl">

          {title}{' '}

          <span className="text-[#e7bd58]">
            {highlight}
          </span>

        </h1>

        {description && (

          <p className="mt-2 max-w-2xl text-[11px] leading-6 text-slate-500 sm:text-xs">
            {description}
          </p>

        )}

      </div>

      {actions && (

        <div className="flex flex-wrap items-center gap-2">
          {actions}
        </div>

      )}

    </div>

  );

}