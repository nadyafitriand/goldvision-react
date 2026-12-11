import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  CandlestickChart,
  ChevronDown,
  Database,
  Gauge,
  Layers3,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

import { Link } from 'react-router-dom';
import Brand from '../components/Brand';
import Reveal from '../components/Reveal';
import useParallax from '../hooks/useParallax';
import useCountUp from '../hooks/useCountUp';

const features = [
  {
    icon: CandlestickChart,
    number: '01',
    title: 'Market Overview',
    tag: 'MARKET DATA',
    text: 'Pantau harga emas melalui data historis dan harga live dari backend.',
  },
  {
    icon: TrendingUp,
    number: '02',
    title: 'Price Forecasting',
    tag: 'XGBOOST',
    text: 'Amati proyeksi harga emas untuk 21 hari perdagangan dan horizon 1–12 bulan.',
  },
  {
    icon: Gauge,
    number: '03',
    title: 'Model Validation',
    tag: 'WALK-FORWARD',
    text: 'Evaluasi performa model dan bandingkan dengan baseline.',
  },
  {
    icon: BrainCircuit,
    number: '04',
    title: 'News Sentiment',
    tag: 'FINBERT',
    text: 'Analisis berita ekonomi real-time + arsip berdasarkan sentimen positif, netral, dan negatif.',
  },
];

const methods = [
  {
    icon: Database,
    step: '01',
    title: 'Market Data',
    text: 'Data harga emas menjadi dasar pemantauan pergerakan pasar.',
  },
  {
    icon: TrendingUp,
    step: '02',
    title: 'Price Prediction',
    text: 'XGBoost memproyeksikan harga melalui fitur dalam pipeline model.',
  },
  {
    icon: BrainCircuit,
    step: '03',
    title: 'News Sentiment',
    text: 'FinBERT mengklasifikasikan berita ekonomi sebagai informasi pendukung.',
  },
];

// Hero stat kecil yang naik dari 0 saat masuk viewport.
const heroStats = [
  { label: 'Pipeline end-to-end', value: 100, suffix: '%', format: 'round' },
  { label: 'Walk-forward folds', value: 4, suffix: '', format: 'round' },
  { label: 'Forecast horizon', value: 12, suffix: ' bln', format: 'round' },
];

// Path hero chart — di-share antara line stroke dan area fill.
const HERO_LINE_POINTS =
  'M0 142 L22 136 L43 144 L64 119 L83 128 L104 108 L124 116 L144 92 L164 101 L184 88 L205 110 L225 80 L245 89 L264 70 L285 77 L305 57 L325 69 L345 47 L366 60 L385 38 L405 48 L425 27 L445 40 L466 23 L488 32 L520 12';

const HERO_LINE_LENGTH = 720; // cukup panjang untuk menutupi path di atas.

function TerminalPreview() {
  const wrapRef = useRef(null);
  const [active, setActive] = useState(false);
  const targetRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(0);

  // Cursor-follow radial glow di balik terminal preview.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const node = wrapRef.current;
    if (!node) return;

    const onMove = (event) => {
      const rect = node.getBoundingClientRect();
      targetRef.current = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      setActive(true);
      if (rafRef.current) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = 0;
        node.style.setProperty('--mx', `${targetRef.current.x}px`);
        node.style.setProperty('--my', `${targetRef.current.y}px`);
      });
    };

    const onLeave = () => setActive(false);

    node.addEventListener('mousemove', onMove);
    node.addEventListener('mouseleave', onLeave);

    return () => {
      node.removeEventListener('mousemove', onMove);
      node.removeEventListener('mouseleave', onLeave);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div ref={wrapRef} className="terminal-preview relative mx-auto w-full max-w-[650px]">
      <div
        className={`hero-cursor-glow ${active ? 'is-active' : ''}`}
        aria-hidden="true"
      />
      <div className="terminal-preview-glow" />

      <div className="terminal-window relative overflow-hidden rounded-2xl border border-white/[.11] bg-[#0c1116] shadow-[0_34px_100px_rgba(0,0,0,.56)]">

        {/* Window Header */}
        <div className="flex items-center justify-between border-b border-white/[.07] bg-[#11171d] px-4 py-3">

          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-rose-400/80" />
            <span className="h-2 w-2 rounded-full bg-amber-300/80" />
            <span className="h-2 w-2 rounded-full bg-emerald-400/80" />

            <span className="ml-2 text-[9px] font-semibold uppercase tracking-[.18em] text-slate-500">
              GoldVision terminal
            </span>
          </div>

          <span className="text-[9px] text-slate-500">
            Preview mode
          </span>

        </div>

        {/* Instrument */}
        <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-4 sm:px-5">

          <div className="flex items-center gap-3">

            <span className="grid h-10 w-10 place-items-center rounded-lg border border-[#d8b45c]/25 bg-[#d8b45c]/[.08] text-[#e6c36d]">
              <CandlestickChart size={18} />
            </span>

            <div>
              <p className="font-mono text-sm font-bold text-white">
                GC=F
                <span className="font-sans font-normal text-slate-500">
                  {' '}· Gold Futures
                </span>
              </p>

              <p className="mt-1 text-[9px] text-slate-600">
                COMEX · USD / troy ounce
              </p>
            </div>

          </div>

          <div className="text-right">
            <p className="text-[9px] uppercase tracking-wider text-slate-600">
              Instrument
            </p>

            <p className="mt-1 font-mono text-[10px] text-slate-300">
              GOLD / USD
            </p>
          </div>

        </div>

        {/* Market information */}
        <div className="grid grid-cols-3 border-b border-white/[.06]">

          {[
            ['PRICE FEED', 'Backend'],
            ['FORECAST', '1–12 bulan'],
            ['SENTIMENT', 'FinBERT'],
          ].map(([label, value]) => (
            <div
              key={label}
              className="border-r border-white/[.05] px-3 py-3 last:border-r-0 sm:px-4"
            >
              <p className="text-[8px] font-bold tracking-[.15em] text-slate-600">
                {label}
              </p>

              <p className="mt-1.5 text-[10px] font-semibold text-slate-300">
                {value}
              </p>
            </div>
          ))}

        </div>

        {/* Chart Preview */}
        <div className="p-4 sm:p-5">

          <div className="mb-3 flex items-center justify-between">

            <div>
              <p className="text-[9px] font-bold uppercase tracking-[.17em] text-slate-500">
                Market structure
              </p>

              <p className="mt-1 text-xs font-semibold text-slate-200">
                Historical price movement
              </p>
            </div>

            <div className="flex gap-1">
              <span className="rounded-md bg-white/[.06] px-2 py-1 text-[8px] text-slate-400">1D</span>
              <span className="rounded-md border border-[#d8b45c]/25 bg-[#d8b45c]/[.08] px-2 py-1 text-[8px] text-[#e5c36d]">1M</span>
              <span className="rounded-md bg-white/[.06] px-2 py-1 text-[8px] text-slate-400">1Y</span>
            </div>

          </div>

          <div className="relative h-[190px] overflow-hidden rounded-lg border border-white/[.055] bg-[#090e13] p-2 sm:h-[225px]">

            <div
              className="absolute inset-0 opacity-60"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px)',
                backgroundSize: '100% 25%, 12.5% 100%',
              }}
            />

            <svg
              viewBox="0 0 520 190"
              className="relative h-full w-full"
              role="img"
              aria-label="Ilustrasi grafik harga emas"
            >
              <defs>
                <linearGradient id="terminalGoldArea" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="#dcb65b" stopOpacity=".2" />
                  <stop offset="1" stopColor="#dcb65b" stopOpacity="0" />
                </linearGradient>
              </defs>

              <path
                d={`${HERO_LINE_POINTS} V190 H0Z`}
                fill="url(#terminalGoldArea)"
                className="hero-area-animated"
              />

              <path
                d={HERO_LINE_POINTS}
                fill="none"
                stroke="#dfb85e"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                className="hero-line-animated"
                style={{ '--hero-line-length': `${HERO_LINE_LENGTH}` }}
              />

              <line
                x1="0"
                y1="95"
                x2="520"
                y2="95"
                stroke="#e6c16a"
                strokeOpacity=".45"
                strokeDasharray="4 5"
              />

              <circle
                cx="520"
                cy="12"
                r="3.5"
                fill="#f1d58b"
                stroke="#dfb85e"
                strokeWidth="3"
                strokeOpacity=".25"
                className="hero-endpoint"
              />
            </svg>

            <span className="absolute bottom-2 left-3 text-[8px] text-slate-600">
              Illustrative chart · not live price data
            </span>

          </div>

          {/* Model Engines */}
          <div className="mt-3 grid grid-cols-3 gap-2">

            {[
              ['Prediction', 'XGBoost'],
              ['Signal', 'BUY / HOLD / SELL'],
              ['News NLP', 'FinBERT'],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-white/[.055] bg-white/[.025] p-3"
              >
                <p className="text-[8px] uppercase tracking-wider text-slate-600">
                  {label}
                </p>

                <p className="mt-1.5 text-[10px] font-semibold text-slate-200">
                  {value}
                </p>
              </div>
            ))}

          </div>

        </div>

        <div className="flex items-center justify-between border-t border-white/[.06] bg-[#0a0e12] px-4 py-3">
          <span className="text-[8px] uppercase tracking-[.15em] text-slate-600">
            Analytical workspace
          </span>

          <span className="text-[8px] text-slate-500">
            Informational only · no trade execution
          </span>
        </div>

      </div>

    </div>
  );
}

// Indikator kecil yang mengikuti pointer di seluruh halaman (hanya desktop).
function CursorDot() {
  const dotRef = useRef(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });
  const rafRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const onMove = (event) => {
      targetRef.current = { x: event.clientX, y: event.clientY };
      const dot = dotRef.current;
      if (!dot) return;
      const overInteractive = Boolean(
        event.target.closest('a, button, [role="button"]')
      );
      dot.classList.toggle('is-hover', overInteractive);
    };

    const tick = () => {
      rafRef.current = 0;
      const dot = dotRef.current;
      if (!dot) return;
      // Lerp posisi saat ini ke target supaya gerakan tetap halus
      // meskipun pointer meloncat.
      currentRef.current.x +=
        (targetRef.current.x - currentRef.current.x) * 0.22;
      currentRef.current.y +=
        (targetRef.current.y - currentRef.current.y) * 0.22;
      dot.style.transform = `translate3d(${currentRef.current.x}px, ${currentRef.current.y}px, 0) translate(-50%, -50%)`;
      rafRef.current = window.requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove);
    rafRef.current = window.requestAnimationFrame(tick);

    return () => {
      window.removeEventListener('mousemove', onMove);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return <span ref={dotRef} className="cursor-dot" aria-hidden="true" />;
}

// Stat kecil di hero — angka naik dari 0 saat masuk viewport.
function HeroStat({ label, value, suffix, format }) {
  const [shown, ref] = useCountUp(value, { duration: 1100 });
  const display =
    format === 'round' ? Math.round(shown).toLocaleString('en-US') : shown.toFixed(1);
  return (
    <div ref={ref} className="grid gap-1.5">
      <p className="font-mono text-[10px] text-slate-500">{label}</p>
      <p className="stat-number font-mono text-lg font-semibold text-[#e7c66f]">
        {display}
        <span className="text-[12px] text-slate-500">{suffix}</span>
      </p>
    </div>
  );
}

export default function Home() {
  // Parallax offset — angka kecil supaya efek subtle (tidak membuat pusing).
  const orbOffsetA = useParallax(0.08);
  const orbOffsetB = useParallax(0.12);
  const orbOffsetC = useParallax(0.06);

  return (
    <div className="home-shell min-h-screen overflow-hidden bg-[#080b0f] text-white">

      <CursorDot />

      {/* Navigation */}
      <header className="relative z-20 mx-auto flex max-w-[1500px] items-center justify-between px-5 py-5 sm:px-9 lg:px-14">

        <Brand />

        <nav className="hidden items-center gap-8 text-[11px] font-medium text-slate-400 md:flex">
          <a href="#platform" className="transition hover:text-white">Platform</a>
          <a href="#method" className="transition hover:text-white">Methodology</a>
          <a href="#about" className="transition hover:text-white">About</a>
        </nav>

        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg border border-[#d8b45c]/35 bg-[#d8b45c]/[.09] px-4 py-2.5 text-[11px] font-bold text-[#f0d58c] transition hover:bg-[#d8b45c]/[.16]"
        >
          Open terminal
          <ArrowUpRight size={14} />
        </Link>

      </header>

      <main>

        {/* HERO */}
        <section className="hero-grid relative mx-auto grid max-w-[1500px] items-center gap-14 px-5 pb-24 pt-12 sm:px-9 sm:pt-16 lg:grid-cols-[.92fr_1.08fr] lg:px-14 lg:pb-32 lg:pt-20">

          {/* Static warm glow */}
          <div className="pointer-events-none absolute -left-52 top-0 h-[560px] w-[560px] rounded-full bg-[#b58b34]/[.085] blur-[145px]" />

          {/* Parallax orbs — bergerak mengikuti scroll */}
          <span
            className="parallax-orb parallax-orb-a"
            style={{ transform: `translate3d(0, ${orbOffsetA}px, 0)` }}
            aria-hidden="true"
          />
          <span
            className="parallax-orb parallax-orb-b"
            style={{ transform: `translate3d(0, ${-orbOffsetB}px, 0)` }}
            aria-hidden="true"
          />

          <div className="relative z-10 max-w-2xl">

            <Reveal className="inline-flex items-center gap-2 rounded-full border border-[#d7b45d]/20 bg-[#d7b45d]/[.07] px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.2em] text-[#dfc16f]" delay={40}>
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#e7bd58]">
                <span className="absolute inset-0 animate-ping rounded-full bg-[#e7bd58]/60" />
              </span>
              Gold market intelligence
            </Reveal>

            <Reveal delay={130}>
              <h1 className="mt-7 text-[clamp(3.15rem,7vw,6.35rem)] font-semibold leading-[.94] tracking-[-.075em]">
                Read the market.
                <br />
                <span className="gold-gradient-text">
                  Understand gold.
                </span>
              </h1>
            </Reveal>

            <Reveal delay={220}>
              <p className="mt-7 max-w-xl text-sm leading-7 text-slate-400 sm:text-[15px]">
                GoldVision menyatukan pemantauan harga emas,
                prediksi machine learning, evaluasi model,
                dan sentimen berita ekonomi dalam satu ruang analisis.
              </p>
            </Reveal>

            <Reveal delay={300} className="mt-9 flex flex-wrap items-center gap-3">

              <Link
                to="/dashboard"
                className="inline-flex items-center gap-3 rounded-lg bg-[#e1ba59] px-5 py-3.5 text-xs font-extrabold text-[#17130a] shadow-[0_12px_38px_rgba(215,177,79,.16)] transition hover:-translate-y-0.5 hover:bg-[#f0cd72]"
              >
                Explore market
                <ArrowRight size={15} />
              </Link>

              <a
                href="#platform"
                className="inline-flex items-center gap-2 rounded-lg border border-white/[.11] px-5 py-3.5 text-xs font-semibold text-slate-300 transition hover:bg-white/[.035]"
              >
                Explore features
                <ChevronDown size={14} />
              </a>

            </Reveal>

            {/* Stat strip dengan angka yang naik dari 0 */}
            <Reveal delay={360} className="mt-10 grid max-w-md grid-cols-3 gap-5 border-t border-white/[.07] pt-5">
              {heroStats.map((stat) => (
                <HeroStat key={stat.label} {...stat} />
              ))}
            </Reveal>

            <Reveal delay={430} className="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-[10px] text-slate-500">

              <span className="inline-flex items-center gap-2">
                <ShieldCheck size={13} className="text-[#d6b45b]" />
                Tanpa login dan registrasi
              </span>

              <span className="inline-flex items-center gap-2">
                <Layers3 size={13} className="text-[#d6b45b]" />
                Data dan model backend
              </span>

              <span className="inline-flex items-center gap-2">
                <Activity size={13} className="text-[#d6b45b]" />
                Informasi pasar
              </span>

            </Reveal>

          </div>

          <Reveal className="relative z-10" delay={220}>
            <TerminalPreview />
          </Reveal>

        </section>

        {/* Parallax orb ketiga — muncul di section features */}
        <span
          className="parallax-orb parallax-orb-c"
          style={{ transform: `translate3d(0, ${orbOffsetC}px, 0)` }}
          aria-hidden="true"
        />

        {/* FEATURES */}
        <section
          id="platform"
          className="scroll-mt-10 border-y border-white/[.06] bg-[#0c1116] px-5 py-20 sm:px-9 lg:px-14 lg:py-24"
        >

          <div className="mx-auto max-w-[1320px]">

            <Reveal className="mb-10 max-w-2xl">
              <p className="text-[9px] font-extrabold uppercase tracking-[.25em] text-[#c8a44b]">
                Platform capabilities / 01—04
              </p>

              <h2 className="mt-4 text-3xl font-semibold tracking-[-.055em] sm:text-4xl">
                Market tools, in one workspace.
              </h2>

              <p className="mt-4 text-sm leading-7 text-slate-400">
                Navigasi analisis yang dirancang seperti terminal pasar:
                ringkas, fokus pada data, dan mudah ditelusuri.
              </p>
            </Reveal>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">

              {features.map(({ icon: Icon, number, title, tag, text }, index) => (
                <Reveal key={number} delay={index * 85} className="h-full">

                  <article className="feature-card group h-full rounded-xl border border-white/[.075] bg-[#10161c] p-5 transition duration-300 hover:-translate-y-1 hover:border-[#d8b45c]/30 hover:bg-[#131a20]">

                    <div className="flex items-center justify-between">

                      <span className="grid h-10 w-10 place-items-center rounded-lg border border-[#d8b45c]/20 bg-[#d8b45c]/[.07] text-[#e4c36d] transition group-hover:scale-110 group-hover:bg-[#d8b45c]/15">
                        <Icon size={18} />
                      </span>

                      <span className="font-mono text-[10px] text-slate-600">
                        {number}
                      </span>

                    </div>

                    <p className="mt-6 text-[8px] font-bold tracking-[.2em] text-[#b79a57]">
                      {tag}
                    </p>

                    <h3 className="mt-2 text-sm font-semibold text-slate-100">
                      {title}
                    </h3>

                    <p className="mt-2 text-[11px] leading-6 text-slate-500">
                      {text}
                    </p>

                  </article>

                </Reveal>
              ))}

            </div>

          </div>

        </section>

        {/* METHODOLOGY */}
        <section
          id="method"
          className="scroll-mt-10 mx-auto grid max-w-[1320px] gap-12 px-5 py-20 sm:px-9 lg:grid-cols-[.82fr_1.18fr] lg:px-14 lg:py-24"
        >

          <Reveal>

            <p className="text-[9px] font-extrabold uppercase tracking-[.25em] text-[#c8a44b]">
              Analytical workflow
            </p>

            <h2 className="mt-4 text-3xl font-semibold tracking-[-.055em] sm:text-4xl">
              Prediction needs context.
            </h2>

            <p className="mt-5 max-w-md text-sm leading-7 text-slate-400">
              Sinyal model bukan jaminan hasil pasar.
              GoldVision menyajikan hasil prediksi bersama evaluasi
              dan konteks berita agar pengguna dapat membaca informasi
              secara lebih utuh.
            </p>

            <Link
              to="/validasi"
              className="mt-7 inline-flex items-center gap-2 text-xs font-bold text-[#e4c36d] transition hover:text-[#f2d88a]"
            >
              Explore model validation
              <ArrowRight size={14} />
            </Link>

          </Reveal>

          <div className="grid gap-3">

            {methods.map(({ icon: Icon, step, title, text }, index) => (
              <Reveal key={step} delay={index * 100}>

                <div className="method-card flex gap-4 rounded-xl border border-white/[.07] bg-[#10151b] p-5 transition hover:-translate-x-1 hover:border-[#d8b45c]/25">

                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[#d8b45c]/20 bg-[#d8b45c]/[.07] text-[#dfc16f]">
                    <Icon size={17} />
                  </div>

                  <div className="min-w-0">

                    <div className="flex flex-wrap items-center gap-3">

                      <span className="font-mono text-[9px] text-[#b79a57]">
                        {step}
                      </span>

                      <h3 className="text-sm font-semibold text-slate-100">
                        {title}
                      </h3>

                    </div>

                    <p className="mt-2 text-[11px] leading-6 text-slate-500">
                      {text}
                    </p>

                  </div>

                </div>

              </Reveal>
            ))}

          </div>

        </section>

        {/* CTA */}
        <section
          id="about"
          className="scroll-mt-10 px-5 pb-20 sm:px-9 lg:px-14 lg:pb-24"
        >

          <Reveal className="mx-auto max-w-[1320px]">

            <div className="cta-terminal relative overflow-hidden rounded-2xl border border-[#d8b45c]/20 bg-[#10161b] p-7 sm:p-10 md:flex md:items-center md:justify-between md:gap-8">

              <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-[#d8b45c]/[.08] blur-[90px]" />

              <div className="relative">

                <p className="text-[9px] font-extrabold uppercase tracking-[.25em] text-[#d7b85f]">
                  Start exploring
                </p>

                <h2 className="mt-3 text-2xl font-semibold tracking-[-.045em] sm:text-3xl">
                  Step into the GoldVision terminal.
                </h2>

                <p className="mt-3 max-w-xl text-sm leading-6 text-slate-400">
                  Buka ruang analisis untuk memantau harga,
                  membaca proyeksi model, dan mengeksplorasi sentimen berita.
                </p>

              </div>

              <Link
                to="/dashboard"
                className="relative mt-7 inline-flex shrink-0 items-center gap-3 rounded-lg bg-[#e1ba59] px-5 py-3.5 text-xs font-extrabold text-[#17130a] transition hover:-translate-y-0.5 hover:bg-[#f0cd72] md:mt-0"
              >
                Open GoldVision
                <ArrowRight size={15} />
              </Link>

            </div>

          </Reveal>

        </section>

      </main>

      <footer className="border-t border-white/[.06] px-5 py-6 text-center text-[9px] tracking-wide text-slate-600 sm:px-9">
        © 2026 GoldVision Intelligence Platform · Untuk tujuan informasi dan penelitian
      </footer>

    </div>
  );
}
