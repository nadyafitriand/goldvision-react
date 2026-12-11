import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import Home from './pages/Home';
import { LoadingState } from './components/EmptyState';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Validation = lazy(() => import('./pages/Validation'));
const Sentiment = lazy(() => import('./pages/Sentiment'));
const News = lazy(() => import('./pages/News'));

function NotFound() {
  return <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center text-center"><p className="font-mono text-6xl font-semibold text-[#d8b45c]">404</p><h1 className="mt-4 text-xl font-semibold text-white">Halaman tidak ditemukan</h1><p className="mt-2 text-sm text-slate-500">Alamat yang lu buka tidak tersedia.</p><a href="/" className="mt-6 rounded-xl bg-[#e1ba59] px-4 py-2.5 text-xs font-bold text-[#17130a]">Kembali ke beranda</a></div>;
}

export default function App() {
  return <BrowserRouter>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<Suspense fallback={<LoadingState label="Membuka dashboard" />}><Dashboard /></Suspense>} />
        <Route path="/validasi" element={<Suspense fallback={<LoadingState label="Membuka validasi model" />}><Validation /></Suspense>} />
        <Route path="/sentimen" element={<Suspense fallback={<LoadingState label="Membuka analisis sentimen" />}><Sentiment /></Suspense>} />
        <Route path="/news" element={<Suspense fallback={<LoadingState label="Membuka economic news" />}><News /></Suspense>} />
      </Route>
      <Route path="/app" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </BrowserRouter>;
}
