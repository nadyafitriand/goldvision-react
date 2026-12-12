import { useEffect, useState } from 'react';

import {
  NavLink,
  Outlet,
  useLocation,
} from 'react-router-dom';

import {
  Activity,
  BarChart3,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Newspaper,
  RadioTower,
  X,
} from 'lucide-react';

import Brand from '../components/Brand';
import StatusPill from '../components/StatusPill';
import MarketTicker from '../components/MarketTicker';

import { api } from '../lib/api';
import { useGoldMarketStatus } from '../lib/market';


const links = [
  {
    to: '/dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    section: 'MARKET',
  },
  {
    to: '/validasi',
    label: 'Validasi Model',
    icon: BarChart3,
    section: 'RESEARCH',
  },
  {
    to: '/sentimen',
    label: 'Analisis Sentimen',
    icon: Activity,
    section: 'RESEARCH',
  },
  {
    to: '/news',
    label: 'Economic News',
    icon: Newspaper,
    section: 'RESEARCH',
  },
];

// Judul tab browser mengikuti nama halaman yang sedang dibuka.
const PAGE_TITLES = {
  '/dashboard': 'Dashboard',
  '/validasi': 'Validasi Model',
  '/sentimen': 'Analisis Sentimen',
  '/news': 'Economic News',
};


function SidebarContent({ onNavigate }) {
  return (
    <>

      <div className="px-5 pb-7 pt-6">
        <Brand to="/" />
      </div>

      <div className="mx-4 mb-5 rounded-xl border border-[#d8b45c]/15 bg-[#d8b45c]/[.045] p-3">

        <div className="flex items-center gap-2">

          <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#d8b45c]/[.1] text-[#e4c36d]">
            <RadioTower size={14} />
          </span>

          <div>

            <p className="text-[9px] font-bold uppercase tracking-[.15em] text-slate-300">
              Trading workspace
            </p>

            <p className="mt-0.5 text-[9px] text-slate-600">
              Gold futures · GC=F
            </p>

          </div>

        </div>

      </div>

      <nav className="grid gap-1 px-3">

        {links.map(({ to, label, icon: Icon, section }, index) => (

          <div key={to}>

            {(index === 0 || links[index - 1].section !== section) && (

              <p className={`px-3 pb-2 text-[8px] font-extrabold tracking-[.22em] text-slate-600 ${index === 0 ? '' : 'pt-5'}`}>
                {section}
              </p>

            )}

            <NavLink
              to={to}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-lg px-3 py-3 text-[11px] font-semibold transition-colors ${
                  isActive
                    ? 'border border-[#e4bc5a]/15 bg-[#e4bc5a]/[.09] text-[#f0d27d]'
                    : 'border border-transparent text-slate-500 hover:bg-white/[.035] hover:text-slate-200'
                }`
              }
            >

              <Icon size={15} className="shrink-0 opacity-80" />

              <span>{label}</span>

              <ChevronRight
                size={12}
                className="ml-auto opacity-0 transition group-[.active]:opacity-60"
              />

            </NavLink>

          </div>

        ))}

      </nav>

      <div className="mt-auto px-4 pb-5 pt-8">

        <div className="rounded-xl border border-white/[.06] bg-white/[.02] p-3">

          <div className="flex items-center justify-between">

            <span className="text-[9px] font-bold text-slate-300">
              MODEL ENGINES
            </span>

            <span className="h-1.5 w-1.5 rounded-full bg-[#d8b45c]" />

          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">

            <span className="rounded-md bg-white/[.05] px-2 py-1 text-[8px] font-semibold text-slate-400">
              XGBoost
            </span>

            <span className="rounded-md bg-white/[.05] px-2 py-1 text-[8px] font-semibold text-slate-400">
              FinBERT
            </span>

          </div>

          <p className="mt-3 text-[9px] leading-4 text-slate-600">
            Analisis informasi pasar. Tidak mengeksekusi transaksi.
          </p>

        </div>

        <p className="mt-4 px-1 text-[8px] tracking-wide text-slate-700">
          © 2026 GOLDVISION TERMINAL
        </p>

      </div>

    </>
  );
}


export default function AppLayout() {

  const [mobileOpen, setMobileOpen] = useState(false);
  const [online, setOnline] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const marketStatus = useGoldMarketStatus();

  const location = useLocation();

  const page =
    links.find((link) => link.to === location.pathname)?.label ||
    'Workspace';


 useEffect(() => {
  let active = true;
  const controller = new AbortController();

  async function checkBackend() {
    try {
      const response = await api.health(controller.signal);

      if (active) {
        setOnline(response.status === 'ok');
        setUpdatedAt(new Date());
      }
    } catch (error) {
      if (active && error.name !== 'AbortError') {
        setOnline(false);
      }
    }
  }

  checkBackend();

  const interval = window.setInterval(
    checkBackend,
    60000
  );

  return () => {
    active = false;
    controller.abort();
    window.clearInterval(interval);
  };
}, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Judul tab browser mengikuti nama halaman.
  useEffect(() => {
    const title = PAGE_TITLES[location.pathname];
    document.title = title
      ? `${title} · GoldVision`
      : 'GoldVision — Gold Market Intelligence';
  }, [location.pathname]);


  return (

    <div className="terminal-app min-h-screen bg-[#080b0f] text-slate-100">

      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[236px] flex-col border-r border-white/[.065] bg-[#0b1015] lg:flex">

        <SidebarContent />

      </aside>


      {/* Mobile Backdrop */}
      {mobileOpen && (
        <button
          aria-label="Tutup navigasi"
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}


      {/* Mobile Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[276px] flex-col border-r border-white/[.08] bg-[#0b1015] transition-transform duration-200 lg:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >

        <div className="flex justify-end px-4 pt-4">

          <button
            className="icon-button"
            onClick={() => setMobileOpen(false)}
            aria-label="Tutup menu"
          >
            <X size={17} />
          </button>

        </div>

        <SidebarContent onNavigate={() => setMobileOpen(false)} />

      </aside>


      {/* Main Content */}
      <div className="min-h-screen lg:pl-[236px]">

        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-white/[.065] bg-[#090d11]/95 px-4 backdrop-blur-xl sm:px-7 xl:px-9">

          <div className="flex min-w-0 items-center gap-3">

            <button
              className="icon-button lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
            >
              <Menu size={17} />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-[10px] text-slate-600">

              <span className="hidden sm:inline">
                TERMINAL
              </span>

              <ChevronRight size={11} className="hidden sm:inline" />

              <span className="truncate font-semibold text-slate-200">
                {page}
              </span>

            </div>

          </div>


          <div className="flex shrink-0 items-center gap-3">

            <span className="hidden text-[9px] text-slate-600 xl:inline">

              {updatedAt
                ? `Last check ${updatedAt.toLocaleTimeString('id-ID', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Connection status'}

            </span>

            <StatusPill online={online}>
              {online ? 'API connected' : 'API offline'}
            </StatusPill>

          </div>

        </header>


        {/* Market Ticker */}
        <MarketTicker online={online} marketStatus={marketStatus} />


        {/* Page Content */}
        <main className="terminal-main mx-auto w-full max-w-[1680px] px-4 py-6 sm:px-7 sm:py-7 xl:px-9">

          <Outlet />

        </main>


        <footer className="border-t border-white/[.05] px-4 py-4 text-center text-[8px] uppercase tracking-[.15em] text-slate-700 sm:px-7 lg:px-9">

          GoldVision · Market intelligence terminal · Informational use only

        </footer>

      </div>

    </div>

  );
}