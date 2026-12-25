import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { rupees } from '../../shared/days';
import { shortName } from '../../shared/names';
import type { Deal, Hit, Sale } from '../../shared/types';
import { compare, ENOUGH_DAYS } from '../../shared/verdict';
import { StarIcon } from './icons';
import { Photo } from './Photo';
import { ShopLogo } from './ShopLogo';
import { Trend } from './Trend';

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

/** "Lowest in six months", or in as many days as we know. Nothing when it was cheaper before, or when we know too few. */
export function lowest({ low, days, price }: Deal): string | null {
  if (low === null || days === null || days < ENOUGH_DAYS || compare(low, price) === 'less') return null;
  return `Lowest in ${days >= 170 ? 'six months' : `${days} days`}`;
}
const Stars = ({ of: { rating, ratings } }: { of: Deal }) =>
  rating ? (
    <span className="stars">
      <StarIcon />
      {rating.toFixed(1)}
      {ratings ? ` (${short(ratings)})` : ''}
      <span className="sr"> out of 5{ratings ? `, from ${ratings} ratings` : ''}</span>
    </span>
  ) : null;
const short = (n: number): string =>
  n.toLocaleString('en-IN', { notation: 'compact', maximumFractionDigits: n < 10_000 ? 1 : 0 });

export function DealCard({ deal, className = '' }: { deal: Deal; className?: string }) {
  const best = lowest(deal);
  return (
    <Card hit={deal} className={className} flag={`${deal.off}% below usual`} note={best}>
      <Trend deal={deal} />
      <Shop of={deal}>usually {rupees(deal.usual)}</Shop>
      <Stars of={deal} />
    </Card>
  );
}
/** Reduced by the brand's own account. Its flag has another colour, because this says less than being below the usual price. */
export function SaleCard({ sale, className = '' }: { sale: Sale; className?: string }) {
  return (
    <Card
      hit={sale}
      className={`sale ${className}`}
      flag={`${sale.off}% off`}
      note={sale.was ? `${rupees(sale.was - sale.price)} less than before` : null}
    >
      <Shop of={sale}>
        printed price <s>{rupees(sale.printed)}</s>
      </Shop>
    </Card>
  );
}
/** The day's best, large enough to see why. */
export function BigDeal({ deal, label, className = '' }: { deal: Deal; label: string; className?: string }) {
  const best = lowest(deal);
  return (
    <Link
      to="/p/$key"
      params={{ key: deal.key }}
      preload="intent"
      className={`bigdeal ${className}`}
      data-key={deal.key}
    >
      <div className="pic">
        <Photo src={deal.image} px={760} now />
      </div>
      <div className="words">
        <p className="ribbon">{label}</p>
        <h2>{shortName(deal.name, 90)}</h2>
        <p className="p num">{rupees(deal.price)}</p>
        <p className="why">
          <b>{deal.off}% below usual.</b> It normally costs {rupees(deal.usual)}, so you save{' '}
          {rupees(deal.usual - deal.price)}.
        </p>
        <Trend deal={deal} />
        {deal.trend && (
          <p className="ends" aria-hidden="true">
            <span>Six months ago</span>
            <span>Today</span>
          </p>
        )}
        <ul className="knows">
          <li>
            <ShopLogo of={deal.shopName} /> {deal.shopName}
          </li>
          {best && <li>{best}</li>}
          {deal.rating && (
            <li>
              <Stars of={deal} />
            </li>
          )}
        </ul>
      </div>
    </Link>
  );
}
const Shop = ({ of, children }: { of: Hit; children: ReactNode }) => (
  <small>
    <ShopLogo of={of.shopName} />
    <span>
      {of.shopName}, {children}
    </span>
  </small>
);
export function Card({
  hit,
  flag,
  note,
  className = '',
  children,
}: {
  hit: Hit;
  flag?: string;
  /** Something good to say about it, below the picture. */
  note?: string | null;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Link to="/p/$key" params={{ key: hit.key }} preload="intent" className={`card ${className}`} data-key={hit.key}>
      <div className="pic">
        <Photo src={hit.image} px={480} />
        {flag && <span className="off">{flag}</span>}
        {note && <span className="note">{note}</span>}
      </div>
      <h3>{hit.name}</h3>
      <div className="p num">{rupees(hit.price)}</div>
      {children ?? (
        <small>
          <ShopLogo of={hit.shopName} />
          <span>{hit.shopName}</span>
        </small>
      )}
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
