import { rupees } from '../../shared/days';
import { heights } from '../../shared/trend';
import type { Deal } from '../../shared/types';

const TOP = 6,
  ROOM = 88; // of 100, so that neither the line nor today's dot is cut off
const y = (height: number): number => TOP + (1 - height) * ROOM;

/** Half a year of prices in one small line, with the usual price dashed and a dot for today. */
export function Trend({ deal: { trend, low, high, usual, price } }: { deal: Deal }) {
  const points = heights(trend),
    last = points.at(-1);
  if (low === null || high === null || last == null || high <= low) return null;
  const x = (i: number) => (i / points.length) * 100;
  let line = '',
    area = '',
    start: number | null = null;
  points.forEach((height, i) => {
    if (height === null) return;
    // A price holds until it changes, so the line goes in steps
    line += `${start === null ? `M${x(i)} ${y(height)}` : `V${y(height)}`}H${x(i + 1)}`;
    if (start === null) {
      start = i;
      area += `M${x(i)} 100`;
    }
    area += `V${y(height)}H${x(i + 1)}`;
    if (points[i + 1] === null || i === points.length - 1) {
      area += 'V100Z';
      start = null;
    }
  });
  return (
    <div className="trend" role="img" aria-label={`Half a year of prices, from ${rupees(low)} to ${rupees(high)}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="under" d={area} />
        <path className="usual" d={`M0 ${y(Math.min(1, Math.max(0, (usual - low) / (high - low))))}H100`} />
        <path className="line" d={line} />
      </svg>
      <i style={{ top: `${y((price - low) / (high - low))}%` }} />
    </div>
  );
}
