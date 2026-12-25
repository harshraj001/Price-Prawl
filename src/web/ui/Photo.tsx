import { useState } from 'react';
import { sized } from '../../shared/pictures';

/** A shop's own picture of a product, at the size we show it. */
export function Photo({
  src,
  px,
  alt = '',
  now = false,
}: {
  src: string;
  /** Twice the width on the page, for sharp screens. */
  px: number;
  alt?: string;
  /** Load it right away. Otherwise it waits until it's nearly in view. */
  now?: boolean;
}) {
  const [whole, setWhole] = useState(''),
    small = sized(src, px);
  if (!src) return null;
  return (
    <img
      src={whole === src ? src : small}
      alt={alt}
      loading={now ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (small !== src) setWhole(src); // this shop changed how it names its sizes
      }}
    />
  );
}
