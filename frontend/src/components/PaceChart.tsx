import { useState } from "react";
import type { Daily } from "../api";
import { eur, shortDay } from "../format";
import { niceTicks, useWidth } from "./ui";

const H = 200;
const PAD = { l: 40, r: 12, t: 12, b: 24 };

/** Cumulative spending vs. the even-spend plan for the month (one axis, two series). */
export function PaceChart({ daily }: { daily: Daily[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = daily.length;
  const lastIdx = daily.reduce((acc, d, i) => (d.cumulative_cents !== null ? i : acc), -1);
  const maxVal = Math.max(...daily.map((d) => Math.max(d.plan_cents, d.cumulative_cents ?? 0)));
  const ticks = niceTicks(maxVal / 100);
  const top = ticks[ticks.length - 1] * 100;
  const plotW = Math.max(0, width - PAD.l - PAD.r);
  const plotH = H - PAD.t - PAD.b;
  const x = (i: number) => PAD.l + (n > 1 ? (i * plotW) / (n - 1) : 0);
  const y = (v: number) => PAD.t + plotH - (v / top) * plotH;

  const spentPts = daily.slice(0, lastIdx + 1).map((d, i) => `${x(i)},${y(d.cumulative_cents ?? 0)}`);
  const planPts = daily.map((d, i) => `${x(i)},${y(d.plan_cents)}`);
  const area = lastIdx >= 0 ? `M${x(0)},${y(0)} L${spentPts.join(" L")} L${x(lastIdx)},${y(0)} Z` : "";

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - box.left - PAD.l) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };
  const h = hover !== null ? daily[hover] : null;
  const xTicks = [0, 7, 14, 21, 28].filter((i) => i < n);

  return (
    <div className="chart" ref={ref}>
      <div className="legend">
        <span><i className="key key-spent" />Dépensé</span>
        <span><i className="key key-plan" />Rythme du budget</span>
      </div>
      {width > 0 && (
        <svg width={width} height={H} onPointerMove={onMove} onPointerLeave={() => setHover(null)}
          role="img" aria-label="Dépenses cumulées du mois comparées au rythme du budget">
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.l} x2={width - PAD.r} y1={y(t * 100)} y2={y(t * 100)} />
              <text className="axis" x={PAD.l - 6} y={y(t * 100) + 4} textAnchor="end">{t} €</text>
            </g>
          ))}
          {xTicks.map((i) => (
            <text key={i} className="axis" x={x(i)} y={H - 6} textAnchor="middle">{shortDay(daily[i].date)}</text>
          ))}
          <polyline className="line-plan" points={planPts.join(" ")} />
          {area && <path className="area-spent" d={area} />}
          {lastIdx >= 0 && <polyline className="line-spent" points={spentPts.join(" ")} />}
          {lastIdx >= 0 && (
            <circle className="dot-spent" cx={x(lastIdx)} cy={y(daily[lastIdx].cumulative_cents ?? 0)} r={4.5} />
          )}
          {hover !== null && (
            <g>
              <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + plotH} />
              {h?.cumulative_cents !== null && h && (
                <circle className="dot-spent" cx={x(hover)} cy={y(h.cumulative_cents ?? 0)} r={4.5} />
              )}
              <circle className="dot-plan" cx={x(hover)} cy={y(daily[hover].plan_cents)} r={4} />
            </g>
          )}
        </svg>
      )}
      {h && (
        <div className="tooltip" style={{ left: Math.min(Math.max(x(hover!), 70), width - 70) }}>
          <div className="tt-title">{shortDay(h.date)}</div>
          {h.cumulative_cents !== null && (
            <div className="tt-row"><i className="key key-spent" /><strong>{eur(h.cumulative_cents)}</strong> dépensé</div>
          )}
          <div className="tt-row"><i className="key key-plan" /><strong>{eur(h.plan_cents)}</strong> prévu</div>
        </div>
      )}
    </div>
  );
}
