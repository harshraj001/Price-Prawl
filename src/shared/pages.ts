/** What each page calls itself, in the browser's tab and in a link someone shares. */
export const PAGES = {
  '/deals': {
    title: 'Cheaper than usual today',
    about: "Things selling below their own normal price right now. The shop's crossed-out price doesn't count.",
  },
  '/shops': {
    title: 'Shops',
    about: 'Every Indian shop Price-Prawl can read, and which ones it can only compare for now.',
  },
  '/play': {
    title: 'Pounce',
    about: 'A daily game of five real price histories. Tap when the price is at its lowest.',
  },
  '/about': {
    title: 'How it works and privacy',
    about: 'How Price-Prawl decides, where its prices come from, and what it keeps about you.',
  },
  '/list': { title: 'My list', about: 'The products you asked Price-Prawl to watch.' },
  '/join': { title: 'Open a list', about: 'Open your list on this device.' },
  '/find': { title: 'Search', about: 'Look up a product by name.' },
  '/share': null,
} as const;
/** The tab's text for a page. */
export const tabTitle = (title: string): string => `${title} | Price-Prawl`;
