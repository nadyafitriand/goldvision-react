import { useEffect, useState } from 'react';

/**
 * Status sesi perdagangan CME/COMEX Gold Futures (GC=F) berbasis waktu New York.
 * Buka: Minggu 18:00 ET s.d. Jumat 17:00 ET (jeda pemeliharaan Senin–Kamis 17:00–18:00 ET).
 */
export function getGoldMarketStatus(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const weekday = map.weekday;
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const mins = hour * 60 + minute;

  if (
    weekday === 'Sat' ||
    (weekday === 'Fri' && mins >= 17 * 60) ||
    (weekday === 'Sun' && mins < 18 * 60)
  ) {
    return {
      isOpen: false,
      code: 'closed_weekend',
      label: 'Pasar tutup (akhir pekan)',
      shortLabel: 'Pasar tutup · Akhir pekan',
      detail: 'Pasar tutup Jumat 17:00 ET – Minggu 18:00 ET (Sabtu–Minggu tidak ada perdagangan).',
    };
  }

  if (mins >= 17 * 60 && mins < 18 * 60) {
    return {
      isOpen: false,
      code: 'closed_break',
      label: 'Pasar tutup (jeda harian)',
      shortLabel: 'Pasar tutup · Jeda harian',
      detail: 'Jeda pemeliharaan harian CME 17:00 – 18:00 ET.',
    };
  }

  return {
    isOpen: true,
    code: 'open',
    label: 'Pasar buka',
    shortLabel: 'Pasar buka',
    detail: 'Sesi perdagangan CME Gold Futures (GC=F) sedang berlangsung.',
  };
}

export function useGoldMarketStatus(intervalMs = 60000) {
  const [status, setStatus] = useState(() => getGoldMarketStatus());

  useEffect(() => {
    const update = () => setStatus(getGoldMarketStatus());
    update();
    const timer = window.setInterval(update, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return status;
}
