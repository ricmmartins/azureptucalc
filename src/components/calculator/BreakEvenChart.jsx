import React from 'react';
import { getBreakEven } from './breakEven.js';
import { number } from './format';

const HEIGHT = 230;

/** Monthly cost of the selected PAYGO mix and of a 1-year PTU reservation as traffic grows. */
export function BreakEvenChart({ paygoCost, yearlyCostAt }) {
  const [width, setWidth] = React.useState(0);
  const ref = React.useRef(null);
  React.useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const crossing = React.useMemo(() => getBreakEven(paygoCost, yearlyCostAt), [paygoCost, yearlyCostAt]);
  const maxScale = crossing ? Math.max(1.5, Math.min(crossing * 1.7, 60)) : 2;
  const points = Array.from({ length: 241 }, (_, i) => {
    const scale = (maxScale * i) / 240;
    return { scale, paygo: paygoCost * scale, yearly: yearlyCostAt(scale || 1e-6) };
  });
  const top = Math.max(...points.map(({ paygo, yearly }) => Math.max(paygo, yearly))) * 1.14;

  const left = 8;
  const right = 8;
  const base = HEIGHT - 28;
  const x = (scale) => left + ((width - left - right) * scale) / maxScale;
  const y = (cost) => base - ((base - 24) * cost) / top;
  const line = (key) => points.map((point, i) => `${i ? 'L' : 'M'}${x(point.scale).toFixed(1)} ${y(point[key]).toFixed(1)}`).join('');

  const end = points[240];
  const paygoOnTop = end.paygo > end.yearly;
  // Lower label sits under its own line, clear of the highest point the text spans
  const labelY = (key, above) => {
    const from = points[Math.round(240 * Math.max(0, 1 - 110 / Math.max(width, 111)))][key];
    const raw = above ? y(Math.max(from, end[key])) - 10 : y(Math.min(from, end[key])) + 20;
    return Math.max(34, Math.min(base - 8, raw));
  };
  const nowY = y(Math.min(paygoCost, yearlyCostAt(1)));
  const flip = x(1) > width * 0.62;

  const message = crossing == null
    ? 'With this mix, a 1-year PTU reservation does not get cheaper at any traffic level up to 40 times yours.'
    : crossing > 1
      ? `A 1-year PTU reservation starts to cost less at about ${number(crossing, 1)} times your current traffic.`
      : `A 1-year PTU reservation costs less from about ${number(crossing * 100)}% of your current traffic.`;

  return (
    <figure className="m-0">
      <div ref={ref} className="w-full" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={`Monthly cost of pay-as-you-go and 1-year PTU as traffic grows. ${message}`} fontSize="13" fontWeight="500">
            <line x1={left} x2={width - right} y1={base} y2={base} stroke="var(--panel-line)" />
            <path d={line('yearly')} fill="none" stroke="#8fd0ff" strokeWidth="3" />
            <path d={line('paygo')} fill="none" stroke="#fff" strokeWidth="3" />
            <text x={width - 10} y={labelY('paygo', paygoOnTop)} textAnchor="end" fill="#fff">Pay-as-you-go</text>
            <text x={width - 10} y={labelY('yearly', !paygoOnTop)} textAnchor="end" fill="#8fd0ff">1-year PTU</text>
            <line x1={x(1)} x2={x(1)} y1="20" y2={base} stroke="#fff" strokeDasharray="3 4" opacity="0.7" />
            <circle cx={x(1)} cy={nowY} r="5" fill="#fff" />
            <text x={x(1) + (flip ? -7 : 7)} y="16" textAnchor={flip ? 'end' : 'start'} fill="#fff">You are here</text>
            <text x={left} y={HEIGHT - 8} fill="var(--panel-mut)">0</text>
            <text x={width - right} y={HEIGHT - 8} textAnchor="end" fill="var(--panel-mut)">{number(maxScale, 1)}× your traffic</text>
          </svg>
        )}
      </div>
      <figcaption className="mt-1 text-[15px]" data-testid="break-even-message">{message}</figcaption>
    </figure>
  );
}
