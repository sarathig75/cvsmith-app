import { bandColor } from './ScoreRing';

export type Area = { key: string; label: string; percent: number; note?: string; hint?: string | null };

/** One bar per area to improve, in the same style as the ATS groups: label and percentage, then a bar in its level colour. */
export function AreaBars({ areas, ariaPrefix }: { areas: Area[]; ariaPrefix: string }) {
  return (
    <div className="flex flex-col gap-3.5">
      {areas.map((a) => {
        const p = Math.round(a.percent);
        return (
          <div key={a.key} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2">
                <span className="text-sm text-slate-900">{a.label}</span>
                <span className="text-xs" style={{ color: bandColor(p) }}>
                  {p}%
                </span>
              </span>
              {a.note && <span className="text-sm text-brand-dark">{a.note}</span>}
            </div>
            <div
              role="progressbar"
              aria-label={`${ariaPrefix} ${a.label}`}
              aria-valuenow={p}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 overflow-hidden rounded-full bg-slate-200"
            >
              <div className="h-2.5" style={{ width: `max(${p}%, 6px)`, background: bandColor(p) }} />
            </div>
            {a.hint && <p className="text-xs text-slate-600">{a.hint}</p>}
          </div>
        );
      })}
    </div>
  );
}
