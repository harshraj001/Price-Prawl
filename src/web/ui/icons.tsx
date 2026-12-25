import type { ReactNode } from 'react';

const line = (children: ReactNode, box = 24) => (
  <svg
    viewBox={`0 0 ${box} ${box}`}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
export const SearchIcon = () =>
  line(
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m16.500 16.500 4.500 4.500" />
    </>,
  );
export const TagIcon = () =>
  line(
    <>
      <path d="M3 12V4h8l10 10-8 8z" />
      <circle cx="7.500" cy="8.500" r="1" />
    </>,
  );
export const BellIcon = () => line(<path d="M6 17v-6a6 6 0 0 1 12 0v6l2 2H4zM10 22h4" />);
export const ShopIcon = () =>
  line(
    <path d="M4 10v11h16V10M2.500 9 5 3h14l2.500 6a3 3 0 0 1-6.300 0 3.200 3.200 0 0 1-6.400 0 3 3 0 0 1-6.300 0z" />,
  );
export const HalfMoon = () =>
  line(
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M12 3.500v17a8.500 8.500 0 0 0 0-17z" fill="currentColor" />
    </>,
  );
export const ShareIcon = () => line(<path d="M12 15V3m-4.500 4.500L12 3l4.500 4.500M5 12v8h14v-8" />);
export const PhoneIcon = () =>
  line(
    <>
      <rect x="7" y="2.500" width="10" height="19" rx="2.500" />
      <path d="M11 18.500h2" />
    </>,
  );
export const KeyIcon = () =>
  line(
    <>
      <circle cx="8" cy="15" r="4.500" />
      <path d="m11.500 11.500 8-8M16 7l3 3" />
    </>,
  );
export const OutIcon = () => line(<path d="M9 5h10v10M19 5 6 18" />);

export const StarIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="m12 2.500 2.900 6.200 6.800.8-5 4.700 1.300 6.700-6-3.300-6 3.300 1.300-6.700-5-4.700 6.800-.8z" />
  </svg>
);
export const Paw = () => (
  <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
    <path d="M20 19c6 0 11 6 11 11 0 4-3 6-6 5-3-1-7-1-10 0-3 1-6-1-6-5 0-5 5-11 11-11z" />
    <ellipse cx="7" cy="18" rx="3.800" ry="5" transform="rotate(-24 7 18)" />
    <ellipse cx="14.500" cy="10.500" rx="4" ry="5.500" transform="rotate(-8 14.500 10.500)" />
    <ellipse cx="25.500" cy="10.500" rx="4" ry="5.500" transform="rotate(8 25.500 10.500)" />
    <ellipse cx="33" cy="18" rx="3.800" ry="5" transform="rotate(24 33 18)" />
  </svg>
);
export const Fish = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 62 34" className={className} aria-hidden="true">
    <path d="M44 17c5-9 11-11 16-11-3 7-3 15 0 22-5 0-11-2-16-11z" fill="#ee6426" />
    <path d="M20 6c3-6 11-7 15-3l-3 5zM22 28c1 5 6 6 9 3l-3-4z" fill="#ee6426" />
    <path d="M2 17C8 4 26-1 40 9c4 3 6 6 7 8-1 2-3 5-7 8C26 35 8 30 2 17z" fill="#ff9a4a" />
    <path d="M5 20c10 8 27 8 37 0-3 5-14 11-25 9-6-1-10-5-12-9z" fill="#ffd3a4" />
    <path
      d="M24 12c2 3 2 7 0 10M30 11c2 4 2 8 0 12"
      stroke="#e8742a"
      strokeWidth="1.600"
      fill="none"
      strokeLinecap="round"
    />
    <circle cx="13" cy="14" r="3.600" fill="#fff" />
    <circle cx="12.300" cy="14" r="1.900" fill="#22130c" />
  </svg>
);
