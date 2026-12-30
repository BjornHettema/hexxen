import { useEffect, useRef, type MutableRefObject } from 'react';
import type { Finger } from '../three/types.ts';
import { unlockAudio } from '../lib/sound.ts';

export interface SwipeThrow {
  strength: number;
  aimX: number;
  vx: number;
  vy: number;
}

export function useSwipe(enabled: boolean, finger: MutableRefObject<Finger>, onThrow: (s: SwipeThrow) => void) {
  const samples = useRef<{ t: number; x: number; y: number }[]>([]);
  const start = useRef<{ x: number; y: number } | null>(null);
  const activePointerId = useRef<number | null>(null);

  useEffect(() => {
    if (enabled) return;
    activePointerId.current = null;
    finger.current.active = false;
    start.current = null;
    samples.current = [];
  }, [enabled, finger]);

  const setNdc = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    finger.current.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    finger.current.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    unlockAudio();
    if (!enabled || e.button !== 0 || activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    finger.current.active = true;
    setNdc(e);
    start.current = { x: e.clientX, y: e.clientY };
    samples.current = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!finger.current.active || activePointerId.current !== e.pointerId) return;
    setNdc(e);

    const native = e.nativeEvent;
    const points = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    for (const pt of points.length ? points : [native]) samples.current.push({ t: pt.timeStamp, x: pt.clientX, y: pt.clientY });
    const cutoff = e.timeStamp - 150;
    while (samples.current.length > 2 && samples.current[0]!.t < cutoff) samples.current.shift();
  };

  const end = (e: React.PointerEvent<HTMLElement>, cancelled: boolean) => {
    if (!finger.current.active || activePointerId.current !== e.pointerId) return;
    activePointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    finger.current.active = false;
    const s = samples.current;
    const st = start.current;
    start.current = null;
    samples.current = [];

    const prev = s[s.length - 1];
    if (prev && e.timeStamp > prev.t && (e.clientX !== prev.x || e.clientY !== prev.y)) {
      s.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
    }
    if (cancelled || !enabled || s.length < 2 || !st) return;
    const last = s[s.length - 1]!;
    let idx = s.findIndex((p) => p.t >= last.t - 100);
    if (idx < 0 || idx >= s.length - 1) idx = Math.max(0, s.length - 2);
    const firstRecent = s[idx]!;
    const dt = Math.max(16, last.t - firstRecent.t);
    const vx = ((last.x - firstRecent.x) / dt) * 1000;
    const vy = ((last.y - firstRecent.y) / dt) * 1000;
    const dy = e.clientY - st.y;
    if (vy < -450 && dy < -40) {
      onThrow({
        strength: Math.max(0, Math.min(1, (-vy - 450) / 2600)),
        aimX: Math.max(-1, Math.min(1, vx / 1400)),
        vx,
        vy,
      });
    }
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => end(e, true),
  };
}
