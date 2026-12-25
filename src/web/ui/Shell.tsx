import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { lazy, type ReactNode, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Answer } from '../../shared/types';
import { meQuery } from '../lib/api';
import { useCalm, useSettings } from '../lib/settings';
import { setCalm, setCoat } from '../scene/cat/live';
import { catPicture } from './CatSpot';
import { show, useOpen } from './Dialog';
import { BellIcon, SearchIcon, ShopIcon, TagIcon } from './icons';
import { Mark } from './Logo';
import { SkySwitch } from './SkySwitch';
import { Toaster } from './toast';

// Dialogs load after the page, so the first look is quick and the first click is too
const load = {
  pet: () => import('./PetDialog'),
  install: () => import('./InstallDialog'),
  keep: () => import('./KeepDialog'),
};
const PetDialog = lazy(async () => ({ default: (await load.pet()).PetDialog })),
  InstallDialog = lazy(async () => ({ default: (await load.install()).InstallDialog })),
  KeepDialog = lazy(async () => ({ default: (await load.keep()).KeepDialog }));

/** Header, footer, dialogs, and whichever page is open. */
export function Shell() {
  const settings = useSettings(),
    calm = useCalm(),
    open = useOpen(),
    { data: me } = useQuery(meQuery),
    path = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    const timer = setTimeout(() => void Promise.allSettled(Object.values(load).map((get) => get())), 3000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => setCalm(calm), [calm]);
  useEffect(() => setCoat(settings.coat), [settings.coat]);
  const unread = me?.unread ?? 0,
    checking = /^\/(p|find)(\/|$)/.test(path);
  return (
    <>
      <a
        className="skip"
        href="#main"
        onClick={(event) => {
          event.preventDefault(); // the address of the join page ends in a code, which this would replace
          document.getElementById('main')?.focus();
        }}
      >
        Skip to the page
      </a>
      <header className="bar">
        <div className="wrap">
          <Link to="/" className="logo">
            <Mark />
            PricePrawl
          </Link>
          <nav aria-label="Main">
            <Link to="/" activeOptions={{ exact: true }} {...(checking && { 'aria-current': 'page' as const })}>
              <SearchIcon />
              Check
            </Link>
            <Link to="/deals">
              <TagIcon />
              Deals
            </Link>
            <Link to="/list">
              <span className="dot">
                {unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
                <BellIcon />
              </span>
              My list{unread > 0 && <span className="sr">, {unread} new</span>}
            </Link>
            <Link to="/shops">
              <ShopIcon />
              Shops
            </Link>
          </nav>
          <PetButton />
          <SkySwitch />
        </div>
      </header>
      <Outlet />
      <footer>
        <div className="wrap">
          <p>
            Price histories come from public price pages and from the shops themselves. Prices change, so check at the
            shop before you pay. PricePrawl earns nothing when you buy.
          </p>
          <p className="links">
            <Link to="/about">How it works and privacy</Link>
            <Link to="/play">Play Pounce</Link>
          </p>
        </div>
      </footer>
      <Suspense fallback={null}>
        {open === 'pet' && <PetDialog onClose={() => show(null)} />}
        {open === 'install' && <InstallDialog onClose={() => show(null)} />}
        {open === 'keep' && <KeepDialog onClose={() => show(null)} />}
      </Suspense>
      <Toaster />
    </>
  );
}

/** A portrait of the visitor's cat. It winks at a mouse or the Tab key, and opens its settings. */
function PetButton() {
  const { name, coat } = useSettings(),
    calm = useCalm(),
    [ready, setReady] = useState(''),
    wink = catPicture(coat, 'wink');
  // Most visitors never need this picture, so it waits until someone comes near
  const perk = () => {
    if (calm || ready === wink) return;
    const image = new Image();
    image.src = wink;
    image.decode().then(
      () => setReady(wink),
      () => {},
    );
  };
  return (
    <button
      type="button"
      className="icon pet"
      aria-label={`Change ${name}'s name, coat and movement`}
      onPointerEnter={(event) => event.pointerType === 'mouse' && perk()}
      onFocus={(event) => event.currentTarget.matches(':focus-visible') && perk()}
      onClick={() => show('pet')}
    >
      <img src={catPicture(coat, 'face')} alt="" width="48" height="48" decoding="sync" />
      {!calm && ready === wink && <img className="wink" src={wink} alt="" width="48" height="48" />}
    </button>
  );
}

/** The page that was here before this one, and whether someone was using something in it. */
let before: { path: string; held: boolean } | null = null;

/** One page: a coloured top that sets the weather, and the rest underneath. */
export function Page({
  title,
  label = title.replace(/ \| PricePrawl$/, ''),
  weather,
  top,
  children,
}: {
  title: string;
  /** What a screen reader says on arriving here. */
  label?: string;
  weather: Answer | 'plain';
  top: ReactNode;
  children?: ReactNode;
}) {
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = main.current!,
      path = location.pathname;
    return () => {
      before = { path, held: el.contains(document.activeElement) };
    };
  }, []);
  useEffect(() => {
    // Moving to another page puts screen readers and the Tab key at its start. The very first page is there already
    if (before && (before.held || before.path !== location.pathname) && !document.querySelector('dialog[open]'))
      main.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    document.body.dataset['a'] = weather;
  }, [weather]);
  useEffect(() => {
    document.title = title;
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', location.origin + location.pathname);
  }, [title]);
  return (
    <main id="main" tabIndex={-1} ref={main} aria-label={label}>
      <div className="field">{top}</div>
      {children}
    </main>
  );
}
