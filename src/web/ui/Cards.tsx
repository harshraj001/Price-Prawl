import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { rupees } from '../../shared/days';
import type { Deal, Hit } from '../../shared/types';
import { Photo } from './Photo';
import { ShopLogo } from './ShopLogo';

const AWNING = ['#c4155a', '#00897b', '#ff9d1c', '#3f6fd8'];
/** A shop's striped awning. */
export function Awning({ index, width = 200 }: { index: number; width?: number }) {
  const color = AWNING[index % AWNING.length]!,
    wide = width / 8,
    stripe = (odd: number) =>
      Array.from(
        { length: 4 },
        (_, i) => `M${(i * 2 + odd) * wide} 0h${wide}v30a${wide / 2} ${wide / 2} 0 0 1-${wide} 0z`,
      ).join('');
  return (
    <svg viewBox={`0 0 ${width} 46`} preserveAspectRatio="none" aria-hidden="true">
      <path d={stripe(0)} fill={color} />
      <path d={stripe(1)} fill="#fff" />
      <path d={stripe(1)} fill={color} opacity=".25" />
      <path d={`M0 0h${width}v7H0z`} fill="#0003" />
      <path d={`M0 24h${width}v6H0z`} fill="#0001" />
    </svg>
  );
}

export function DealCard({ deal, className = '' }: { deal: Deal; className?: string }) {
  return (
    <Card hit={deal} className={className} flag={`${deal.off}% below usual`}>
      {deal.shopName}, usually {rupees(deal.usual)}
    </Card>
  );
}
export function Card({
  hit,
  flag,
  className = '',
  children,
}: {
  hit: Hit;
  flag?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link to="/p/$key" params={{ key: hit.key }} preload="intent" className={`card ${className}`} data-key={hit.key}>
      <div className="pic">
        <Photo src={hit.image} px={480} />
        {flag && <span className="off">{flag}</span>}
      </div>
      <h3>{hit.name}</h3>
      <div className="p num">{rupees(hit.price)}</div>
      <small>
        <ShopLogo of={hit.shopName} />
        <span>{children ?? hit.shopName}</span>
      </small>
    </Link>
  );
}
export const Waiting = ({ count = 8 }: { count?: number }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <div className="card wait" key={i} aria-hidden="true">
        <div className="pic" />
        <h3 />
        <div className="p" />
      </div>
    ))}
  </>
);
