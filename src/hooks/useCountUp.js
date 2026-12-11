import { useEffect, useState } from 'react';

/**
 * Animasi angka naik dari 0 ke `target` saat elemen masuk viewport.
 * Cocok untuk stat kecil di hero / landing page.
 *
 * @param {number} target - nilai akhir.
 * @param {object} options
 * @param {number} options.duration - durasi animasi (ms).
 * @param {number} options.start - nilai awal (default 0).
 * @param {boolean} options.once - berhenti setelah tampil pertama (default true).
 * @returns {[number, (node: HTMLElement|null) => void]}
 */
export default function useCountUp(target, options = {}) {
  const { duration = 1200, start = 0, once = true } = options;
  const [value, setValue] = useState(start);
  const [node, setNode] = useState(null);

  useEffect(() => {
    if (!node) return;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setValue(Number(target));
      return;
    }

    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setValue(Number(target));
      return;
    }

    let raf = 0;
    let triggered = false;

    const animate = () => {
      const startTime = performance.now();
      const from = Number(start) || 0;
      const to = Number(target) || 0;

      const step = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        // easeOutCubic — terasa halus tapi tetap tegas.
        const eased = 1 - Math.pow(1 - t, 3);
        setValue(from + (to - from) * eased);
        if (t < 1) {
          raf = window.requestAnimationFrame(step);
        } else {
          setValue(to);
          raf = 0;
        }
      };

      raf = window.requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !triggered) {
            triggered = true;
            animate();
            if (once) observer.unobserve(entry.target);
          } else if (!entry.isIntersecting && !once) {
            triggered = false;
            setValue(from);
          }
        });
      },
      { threshold: 0.4 }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node, target, duration, start, once]);

  return [value, setNode];
}
