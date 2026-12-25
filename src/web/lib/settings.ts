import { useSyncExternalStore } from 'react';
import { COATS } from '../scene/cat/coats';

export interface Settings {
  name: string;
  coat: string;
  /** Empty until someone chooses, and then we follow the device. */
  movement: '' | 'lively' | 'calm';
  theme: '' | 'light' | 'dark';
  sound: boolean;
}
const KEY = 'prawl',
  START: Settings = { name: 'Prawl', coat: 'calico', movement: '', theme: '', sound: false };
const less = matchMedia('(prefers-reduced-motion: reduce)'),
  night = matchMedia('(prefers-color-scheme: dark)');

function read(): Settings {
  try {
    const saved = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
    if (typeof saved.name !== 'string' || !saved.name.trim()) saved.name = START.name;
    if (!COATS.some((coat) => coat.id === saved.coat)) saved.coat = START.coat;
    return saved;
  } catch {
    return START;
  }
}
let now = read();
const listeners = new Set<() => void>();
const tell = () => {
  apply();
  for (const listener of listeners) listener();
};

/** Calls back at every change, whether it was made here, in another tab, or on the device. */
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const settings = (): Settings => now;
export const isCalm = (): boolean => (now.movement ? now.movement === 'calm' : less.matches);
export const isDark = (): boolean => (now.theme ? now.theme === 'dark' : night.matches);

export function change(next: Partial<Settings>): void {
  now = { ...now, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    /* private windows can't save, and that's fine */
  }
  tell();
}
function apply(): void {
  const root = document.documentElement;
  if (now.theme) root.dataset['theme'] = now.theme;
  else delete root.dataset['theme'];
  root.classList.toggle('calm', isCalm());
}
less.addEventListener('change', tell);
night.addEventListener('change', tell);
addEventListener('storage', (event) => {
  if (event.key === KEY) {
    now = read();
    tell();
  }
});
apply();

// Asking the browser for its width makes it lay out the page on the spot, so it's asked once per change
let width = innerWidth;
const onResize = (listener: () => void) => {
  const measure = () => {
    width = innerWidth;
    listener();
  };
  addEventListener('resize', measure);
  return () => removeEventListener('resize', measure);
};
const widthNow = (): number => width;
export const useWidth = (): number => useSyncExternalStore(onResize, widthNow, widthNow);
export const useSettings = (): Settings => useSyncExternalStore(subscribe, settings, settings);
export const useCalm = (): boolean => useSyncExternalStore(subscribe, isCalm, isCalm);
export const useDark = (): boolean => useSyncExternalStore(subscribe, isDark, isDark);
