/** Set by the build, from what is in the picture folders. */
const version = document.documentElement.dataset['pictures'];

/** The address of a picture. Browsers keep pictures for a week, so a new drawing needs a new address to be seen. */
export const picture = (path: `/${'art' | 'cats'}/${string}`): string => (version ? `${path}?${version}` : path);
