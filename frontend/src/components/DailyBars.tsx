import { useState } from "react";
import type { Daily } from "../api";
import { eur, shortDay } from "../format";
import { niceTicks, useWidth } from "./ui";

const H = 160;
const PAD = { l: 40, r: 12, t: 10, b: 24 };

/** Spending per day, with the daily budget as a reference line. */
export function DailyBars({ daily, dailyBudget, onPick }: {
  daily: Daily[]; dailyBudget: number; onPick?: (date: string) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = daily.length;
  const maxVal = Math.max(dailyBudget, ...daily.map((d) => d.spent_cents ?? 0));
  const ticks = niceTicks(maxVal / 100, 3);
  const top = ticks[ticks.length - 1] * 100;
  const plotW = Math.max(0, width - PAD.l - PAD.r);
  const plotH = H - PAD.t - PAD.b;
  const band = plotW / n;
  const barW = Math.min(24, band * 0.62);
  const y = (v: number) => PAD.t + plotH - (v / top) * plotH;
  const base = y(0);

  const barPath = (cx: number, value: number) => {
    const h = base - y(value);
    const r = Math.min(4, barW / 2, h);
    const x0 = cx - barW / 2;
    const x1 = cx + barW / 2;
    const yt = base - h;
    return `M${x0},${base} V${yt + r} Q${x0},${yt} ${x0 + r},${yt} H${x1 - r} Q${x1},${yt} ${x1},${yt + r} V${base} Z`;
  };
  const h = hover !== null ? daily[hover] : null;

  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Dépenses par jour" onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.l} x2={width - PAD.r} y1={y(t * 100)} y2={y(t * 100)} />
              <text className="axis" x={PAD.l - 6} y={y(t * 100) + 4} textAnchor="end">{t} €</text>
            </g>
          ))}
          {daily.map((d, i) => {
            const cx = PAD.l + band * (i + 0.5);
            return (
              <g key={d.date}>
                {d.spent_cents !== null && d.spent_cents > 0 && (
                  <path className={`bar ${hover === i ? "bar-hover" : ""}`} d={barPath(cx, d.spent_cents)} />
                )}
                <rect className="hit" x={PAD.l + band * i} y={PAD.t} width={band} height={plotH}
                  tabIndex={d.spent_cents ? 0 : -1}
                  onPointerEnter={() => setHover(i)} onFocus={() => setHover(i)}
                  onClick={() => d.spent_cents && onPick?.(d.date)} />
              </g>
            );
          })}
          <line className="ref-line" x1={PAD.l} x2={width - PAD.r} y1={y(dailyBudget)} y2={y(dailyBudget)} />
          <text className="ref-label" x={width - PAD.r} y={y(dailyBudget) - 5} textAnchor="end">
            budget {eur(dailyBudget)}/j
          </text>
          {[0, 7, 14, 21, 28].filter((i) => i < n).map((i) => (
            <text key={i} className="axis" x={PAD.l + band * (i + 0.5)} y={H - 6} textAnchor="middle">
              {shortDay(daily[i].date)}
            </text>
          ))}
        </svg>
      )}
      {h && h.spent_cents !== null && (
        <div className="tooltip" style={{ left: Math.min(Math.max(PAD.l + band * (hover! + 0.5), 70), width - 70) }}>
          <div className="tt-title">{shortDay(h.date)}</div>
          <div className="tt-row"><strong>{eur(h.spent_cents)}</strong> dépensé</div>
          {onPick && h.spent_cents > 0 && <div className="tt-hint">Touche pour voir le détail</div>}
        </div>
      )}
    </div>
  );
}
