export default function MetricCard({
  label,
  value,
  note,
  icon: Icon,
  accent = 'gold',
}) {

  const accents = {

    gold: 'border-[#d8b45c]/20 bg-[#d8b45c]/[.055] text-[#e9c66e]',

    green: 'border-emerald-400/20 bg-emerald-400/[.055] text-emerald-300',

    red: 'border-rose-400/20 bg-rose-400/[.055] text-rose-300',

    blue: 'border-sky-400/20 bg-sky-400/[.055] text-sky-300',

  };

  return (

    <section className="terminal-metric min-w-0 rounded-xl border border-white/[.075] bg-[#0f151a] p-4 transition-colors hover:border-white/[.13] sm:p-5">

      <div className="flex items-start justify-between gap-3">

        <p className="text-[9px] font-bold uppercase tracking-[.14em] text-slate-500">
          {label}
        </p>

        {Icon && (

          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${accents[accent] || accents.gold}`}>

            <Icon size={15} />

          </span>

        )}

      </div>

      <div className="mt-4 break-words font-mono text-[clamp(1.2rem,2vw,1.65rem)] font-semibold tracking-tight text-slate-100">

        {value ?? '—'}

      </div>

      {note && (

        <p className="mt-2 text-[9px] leading-relaxed text-slate-600">
          {note}
        </p>

      )}

    </section>

  );

}