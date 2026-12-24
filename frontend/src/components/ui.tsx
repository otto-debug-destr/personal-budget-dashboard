import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Status } from "../api";

const STATUS: Record<Status, { icon: string; word: string }> = {
  ok: { icon: "✓", word: "OK" },
  warning: { icon: "!", word: "Attention" },
  over: { icon: "✕", word: "Dépassé" },
  none: { icon: "·", word: "Hors budget" },
};

/** Status is never color alone: icon + word + color. */
export function StatusChip({ status, label }: { status: Status; label?: string }) {
  const s = STATUS[status];
  return (
    <span className={`chip chip-${status}`}>
      <span className="chip-icon" aria-hidden>{s.icon}</span>
      {label ?? s.word}
    </span>
  );
}

/** Meter: the fill carries severity, the track is a lighter step. Optional tick = where you should be today. */
export function Meter({ value, max, status, tick }: { value: number; max: number; status: Status; tick?: number }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : value > 0 ? 100 : 0;
  return (
    <div className={`meter meter-${status}`} role="meter" aria-valuenow={value} aria-valuemax={max}>
      <div className="meter-fill" style={{ width: `${pct}%` }} />
      {tick !== undefined && max > 0 && (
        <div className="meter-tick" style={{ left: `${Math.min(100, (tick / max) * 100)}%` }} />
      )}
    </div>
  );
}

export function Card({ title, action, children, className = "" }: {
  title?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Sheet({ open, onClose, title, children }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">✕</button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

/** Measured width of an element, for charts drawn at real pixel size. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Clean tick values: 0, step, 2·step… covering max. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
