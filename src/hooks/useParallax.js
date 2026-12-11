import { useEffect, useState } from 'react';

/**
 * Parallax hook: mengembalikan offset translateY (px) untuk elemen.
 *
 * `factor` antara 0 (no movement) dan 1 (move 1:1 with scroll).
 * Gunakan nilai kecil (0.05 - 0.25) untuk efek subtle di terminal finansial.
 *
 * Menghormati `prefers-reduced-motion` — saat aktif, selalu kembalikan 0.
 */
export default function useParallax(factor = 0.12) {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setOffset(0);
      return;
    }

    let raf = 0;
    const compute = () => {
      raf = 0;
      setOffset(window.scrollY * factor);
    };

    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(compute);
    };

    compute();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [factor]);

  return offset;
}
