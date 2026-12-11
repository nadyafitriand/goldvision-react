import { MoreHorizontal } from 'lucide-react';

export default function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
}) {
  return (
    <section
      className={`terminal-panel min-w-0 rounded-xl border border-white/[.075] bg-[#0f151a] p-4 shadow-[0_12px_36px_rgba(0,0,0,.13)] sm:p-5 ${className}`}
    >

      {(title || subtitle || action) && (

        <div className="mb-4 flex flex-col justify-between gap-2 border-b border-white/[.055] pb-3 sm:flex-row sm:items-start">

          <div className="min-w-0">

            {title && (
              <h2 className="text-[11px] font-bold tracking-wide text-slate-100">
                {title}
              </h2>
            )}

            {subtitle && (
              <p className="mt-1 text-[9px] leading-5 text-slate-500">
                {subtitle}
              </p>
            )}

          </div>

          {action || (
            <MoreHorizontal
              size={15}
              className="hidden text-slate-700 sm:block"
            />
          )}

        </div>

      )}

      {children}

    </section>
  );
}