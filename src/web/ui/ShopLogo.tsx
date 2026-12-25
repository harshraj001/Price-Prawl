import { useState } from 'react';
import { shopByName } from '../../shared/shops';
import type { Shop } from '../../shared/types';
import { Awning } from './Cards';

const COLORS = ['#c4155a', '#00796b', '#3c5cc4', '#8a5200', '#7a3db8'];
interface Props {
  /** A shop, or the name a price came with. */
  of: Shop | string;
  px?: number;
  /** For the few places where the name isn't written next to it. */
  alt?: string;
}
/** The shop's own logo, or the first letter of a shop we don't know. */
export function ShopLogo({ of, px = 22, alt = '' }: Props) {
  const shop = typeof of === 'string' ? shopByName(of) : of,
    name = typeof of === 'string' ? of : of.name,
    [failed, setFailed] = useState('');
  if (shop && failed !== shop.id)
    return (
      <img
        className="brand"
        src={`/logos/${shop.id}.webp`}
        alt={alt}
        width={px}
        height={px}
        loading="lazy"
        decoding="async"
        style={{ ['--z' as string]: `${px}px` }}
        onError={() => setFailed(shop.id)}
      />
    );
  return (
    <span
      className="brand"
      aria-hidden={!alt || undefined}
      style={{ ['--z' as string]: `${px}px`, background: COLORS[name.length % COLORS.length] }}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Little shops in a row, each with its awning and its sign. `link` opens the real one. */
export function Stalls({ shops, link = false }: { shops: Shop[]; link?: boolean }) {
  return (
    <ul className="stalls">
      {shops.map((shop, i) => {
        const inside = (
          <>
            <Awning index={i} />
            <ShopLogo of={shop} px={76} />
            <span>{shop.name}</span>
          </>
        );
        return (
          <li key={shop.id}>
            {link ? (
              <a href={siteOf(shop)} target="_blank" rel="noopener noreferrer">
                {inside}
              </a>
            ) : (
              inside
            )}
          </li>
        );
      })}
    </ul>
  );
}
export const siteOf = (shop: Shop): string => `https://${shop.hosts[0]}`;
