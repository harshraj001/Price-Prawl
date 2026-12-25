import type { Me } from '../../shared/types';
import { call } from './api';

export type PushState = 'on' | 'off' | 'blocked' | 'needs-install' | 'none';
const apple =
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isApple = (): boolean => apple;
export const isInstalled = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const worker = async (): Promise<ServiceWorkerRegistration | null> => {
  if (!('serviceWorker' in navigator)) return null;
  try {
    await navigator.serviceWorker.register('/sw.js');
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
};
export async function pushState(): Promise<PushState> {
  // On an iPhone, a site can only send notifications once it's on the home screen
  if (!('PushManager' in window) || !('Notification' in window))
    return apple && !isInstalled() ? 'needs-install' : 'none';
  if (Notification.permission === 'denied') return 'blocked';
  const ready = await worker();
  return ready && Notification.permission === 'granted' && (await ready.pushManager.getSubscription()) ? 'on' : 'off';
}
const bytes = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (letter) => letter.charCodeAt(0));

export async function turnOn(me: Me): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted')
    return Notification.permission === 'denied' ? 'blocked' : 'off';
  const ready = await worker();
  if (!ready || !me.pushKey) return 'none';
  const old = await ready.pushManager.getSubscription(),
    subscription =
      old ?? (await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(me.pushKey) })),
    { endpoint, keys } = subscription.toJSON();
  await call('/push', { body: { endpoint, keys } });
  return 'on';
}
/** Only looks at what is there already. Waiting for a worker to start could take forever, and leaving a list can't. */
export const subscribed = async (): Promise<PushSubscription | null> =>
  (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription()) ?? null;
export async function turnOff(): Promise<void> {
  const subscription = await subscribed();
  if (!subscription) return;
  await call('/push', { method: 'DELETE', body: { endpoint: subscription.endpoint } }).catch(() => {});
  await subscription.unsubscribe();
}
/** After this browser moved to another list, its notifications have to come from that one. */
export async function followList(): Promise<void> {
  const { endpoint, keys } = (await subscribed().catch(() => null))?.toJSON() ?? {};
  if (endpoint) await call('/push', { body: { endpoint, keys } }).catch(() => {});
}
export async function tryIt(): Promise<boolean> {
  const subscription = await subscribed();
  return (
    !!subscription && (await call<{ sent: boolean }>('/push/test', { body: { endpoint: subscription.endpoint } })).sent
  );
}

/* Installing. The browser offers this once, so it has to be caught early. */
interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
let offer: InstallEvent | null = null;
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event as InstallEvent;
});
export const canInstall = (): boolean => offer !== null;
export async function install(): Promise<'yes' | 'no' | 'by-hand'> {
  if (!offer) return 'by-hand';
  const { outcome } = await offer.prompt();
  offer = null;
  return outcome === 'accepted' ? 'yes' : 'no';
}
