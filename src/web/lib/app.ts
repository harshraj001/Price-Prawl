import { useSyncExternalStore } from 'react';

/* The site as an installed app: whether it is one, and becoming one */
const apple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isApple = (): boolean => apple;
/** Opened from the home screen or the start menu, not in a browser tab. base.css asks the same thing. */
export const inApp = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

let owned = false; // installed, as far as this tab knows
const listeners = new Set<() => void>();
function setOwned(now: boolean): void {
  if (owned === now) return;
  owned = now;
  for (const tell of listeners) tell();
}
const isInstalled = (): boolean => owned || inApp();
const subscribe = (tell: () => void): (() => void) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
};
/** Whether there's any point in offering to install it. */
export const useInstalled = (): boolean => useSyncExternalStore(subscribe, isInstalled, () => false);

/** The browser offers this once, so it has to be caught early. It only does so when the app isn't there. */
interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let offer: InstallEvent | null = null;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
  setOwned(false);
});
addEventListener('appinstalled', () => {
  offer = null;
  setOwned(true);
});
// Some browsers can tell a tab that the app is there. The manifest names it for them
void (navigator as { getInstalledRelatedApps?: () => Promise<unknown[]> })
  .getInstalledRelatedApps?.()
  .then((apps) => apps.length > 0 && setOwned(true))
  .catch(() => {});

export const canInstall = (): boolean => offer !== null;
export async function install(): Promise<'yes' | 'no' | 'by-hand'> {
  if (!offer) return 'by-hand';
  const { outcome } = await offer.prompt();
  offer = null;
  return outcome === 'accepted' ? 'yes' : 'no';
}
