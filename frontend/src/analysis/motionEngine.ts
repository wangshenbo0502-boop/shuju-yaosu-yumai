import { useEffect, useRef, useState } from 'react';

/**
 * GSAP power4.out style smooth number tween hook for monumental stage metrics.
 * Respects prefers-reduced-motion automatically.
 */
export function useTweenedNumber(target: number, durationMs = 460): number {
  const [display, setDisplay] = useState<number>(target);
  const currentRef = useRef<number>(target);

  useEffect(() => {
    if (!Number.isFinite(target)) {
      setDisplay(target);
      currentRef.current = target;
      return;
    }
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(target);
      currentRef.current = target;
      return;
    }

    const from = currentRef.current;
    const delta = target - from;
    if (Math.abs(delta) < 1e-6) {
      setDisplay(target);
      return;
    }

    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // power4.out easing: 1 - (1 - t)^4
      const eased = 1 - Math.pow(1 - t, 4);
      const val = from + delta * eased;
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return display;
}

/**
 * GSAP quickTo-grade 120fps damped cursor-following spotlight & magnetic lens.
 * Updates CSS custom properties directly on containerRef with zero React re-renders!
 */
export function useDampedCursorAura(containerRef: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let curX = targetX;
    let curY = targetY;
    let rafId = 0;
    let active = false;

    const loop = () => {
      curX += (targetX - curX) * 0.13;
      curY += (targetY - curY) * 0.13;
      el.style.setProperty('--yma-aura-x', `${curX.toFixed(1)}px`);
      el.style.setProperty('--yma-aura-y', `${curY.toFixed(1)}px`);

      if (Math.hypot(targetX - curX, targetY - curY) > 0.35) {
        rafId = requestAnimationFrame(loop);
      } else {
        active = false;
      }
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      targetX = e.clientX - rect.left;
      targetY = e.clientY - rect.top;
      if (!active) {
        active = true;
        rafId = requestAnimationFrame(loop);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(rafId);
    };
  }, [containerRef]);
}
