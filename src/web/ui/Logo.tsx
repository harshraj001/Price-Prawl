/** The logo: a P that is a cat. Its head is the bowl of the letter, and its tail hangs down as the stem. */
const eye = (x: number) => `M${x - 4.6} 26.500a4.600 5.600 0 1 0 9.200 0a4.600 5.600 0 1 0-9.200 0z`;
export const LOGO = {
  /** With holes for the eyes, so whatever is behind it looks through. */
  cat: `M14 11.500c0-3.300 3.200-5 6-3.200l8.600 5.600c3.700-.8 7.700-.8 11.400 0l8.600-5.600c2.800-1.800 6-.1 6 3.200V27c0 10.500-8.300 18-20.300 18-3.600 0-6.900-.7-9.800-1.900V48c0 6.600-4 10.300-10.200 10.300-3.200 0-5.300-1.900-5.300-4.500s1.900-4.300 4.300-4.300c.5 0 .7-.3.7-1.200z${eye(27.3)}${eye(41.3)}`,
  pupils:
    'M26.800 27a1.500 3.400 0 1 0 3 0a1.500 3.400 0 1 0-3 0zM40.800 27a1.500 3.400 0 1 0 3 0a1.500 3.400 0 1 0-3 0z',
  nose: 'M32 33.600h4.600c.8 0 1.200.9.6 1.500l-2 2c-.5.5-1.300.5-1.800 0l-2-2c-.6-.6-.2-1.500.6-1.500z',
  ink: '#231800',
  coral: '#ff7a59',
  marigold: '#ffb71b',
};
export const Mark = () => (
  <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="17" />
    <path className="cat-p" fillRule="evenodd" d={LOGO.cat} />
    <path className="pupils" d={LOGO.pupils} />
    <path fill={LOGO.coral} d={LOGO.nose} />
  </svg>
);
