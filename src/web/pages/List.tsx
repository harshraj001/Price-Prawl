import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { rupees } from '../../shared/days';
import { shortName } from '../../shared/names';
import type { Product, Watch } from '../../shared/types';
import { call, client, listQuery, meQuery, productQuery, problemOf, useChange } from '../lib/api';
import { burst, buzz, middle, roll } from '../lib/joy';
import { subscribed } from '../lib/push';
import { useCalm, useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { AskDialog } from '../ui/AskDialog';
import { CatSpot } from '../ui/CatSpot';
import { show } from '../ui/Dialog';
import { Fish, Paw } from '../ui/icons';
import { Jar } from '../ui/Jar';
import { Photo } from '../ui/Photo';
import { PushButton } from '../ui/PushButton';
import { Page } from '../ui/Shell';
import { ShopLogo } from '../ui/ShopLogo';
import { toast } from '../ui/toast';
import { Broken } from './Broken';

const ago = (at: number): string => {
  const minutes = Math.round((Date.now() - at) / 60_000),
    words = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  return minutes < 60
    ? words.format(-minutes, 'minute')
    : minutes < 1440
      ? words.format(-Math.round(minutes / 60), 'hour')
      : words.format(-Math.round(minutes / 1440), 'day');
};
/** How many days ago we last read its price. */
const age = (watch: Watch): number => (Date.now() - watch.checkedAt) / 86_400_000;
const nearness = (watch: Watch): number => (watch.price - watch.target) / watch.target;
/** We stop looking two weeks after a price was reached. What it cost back then is no reason to hurry now. */
const isReady = (watch: Watch): boolean =>
  !watch.paused && watch.inStock && watch.price <= watch.target && age(watch) < 3;
/** The shop or the price source hasn't answered for a week. We keep trying, but nobody should count on hearing from us. */
const isLost = (watch: Watch): boolean => !watch.paused && !watch.caught && age(watch) > 7;

/** When something leaves the list, the Tab key goes on from the next product instead of the top of the page. */
const focusOn = (key: string | undefined): void =>
  void setTimeout(() => {
    if (document.activeElement === document.body)
      (document.getElementById(`item-${key}`) ?? document.querySelector<HTMLElement>('main h1'))?.focus({
        preventScroll: true,
      });
  }, 60); // once the page shows it

/** What the server took off the list. It only accepts it back unchanged. */
type Gone = { was: object | null; id?: number | null };

export function List() {
  const { name } = useSettings(),
    calm = useCalm(),
    // Always asked again, because opening a product may just have read its price
    { data, isPending, error, refetch } = useQuery({ ...listQuery, refetchOnMount: 'always' }),
    { data: me } = useQuery(meQuery),
    [asking, setAsking] = useState<Product | null>(null),
    [opening, setOpening] = useState(''),
    fresh = useRef(new Set<number>()),
    jar = useRef<HTMLElement>(null),
    total = useRef<HTMLDivElement>(null);
  const remove = useChange((key: string) => call<Gone>(`/list/${key}`, { method: 'DELETE' })),
    putBack = useChange((body: { was: object; purchase?: number }) => call('/list/undo', { body })),
    put = useChange(({ key, target }: { key: string; target: number }) =>
      call(`/list/${key}`, { method: 'PUT', body: { target } }),
    ),
    pause = useChange(({ key, paused }: { key: string; paused: boolean }) =>
      call(`/list/${key}`, { method: 'PATCH', body: { paused } }),
    ),
    buy = useChange((watch: Watch) =>
      call<Gone>('/purchases', {
        body: {
          key: watch.key,
          name: watch.name,
          price: watch.price,
          usual: Math.max(watch.price, watch.usual ?? watch.start),
        },
      }),
    ),
    undo = useChange((id: number) => call(`/purchases/${id}`, { method: 'DELETE' })),
    read = useChange(() => call('/catches/read', { body: {} }), true),
    wanted = useRef('');
  const watches = [...(data?.watches ?? [])].sort((a, b) => nearness(a) - nearness(b)),
    ready = watches.filter(isReady).length,
    awake = watches.filter((watch) => !watch.paused && !watch.caught && !isReady(watch) && !isLost(watch)).length,
    lost = watches.filter((watch) => isLost(watch)).length,
    paused = watches.filter((watch) => watch.paused).length,
    unread = me?.unread ?? 0,
    oops = (problem: unknown) => {
      play('sorry');
      toast(problemOf(problem).error);
    };
  for (const one of data?.catches ?? []) if (one.unread) fresh.current.add(one.id);
  // Seeing the list is reading it. The dots stay for this visit, so nothing vanishes under the pointer
  useEffect(() => {
    if (unread > 0) {
      play('drop');
      const timer = setTimeout(() => read.mutate(undefined), 2500);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = async (key: string) => {
    if (opening === key) return;
    setOpening(key);
    wanted.current = key; // only the last one tapped gets the dialog
    try {
      const { product } = await client.fetchQuery(productQuery(key));
      if (wanted.current === key) setAsking(product);
    } catch (problem) {
      if (wanted.current === key) oops(problem);
    }
    if (wanted.current === key) setOpening('');
  };
  const after = ({ key }: Watch): string | undefined => {
    const at = watches.findIndex((watch) => watch.key === key);
    return (watches[at + 1] ?? watches[at - 1])?.key;
  };
  const got = (watch: Watch, at: Element) => {
    if (buy.isPending) return; // two quick taps are still one purchase
    const from = middle(at),
      before = data?.saved ?? 0,
      add = Math.max(0, Math.max(watch.price, watch.usual ?? watch.start) - watch.price);
    buy.mutate(watch, {
      onSuccess: ({ was, id }) => {
        burst(from, ['coin'], 14);
        buzz([10, 30, 10]);
        play(add >= 1000 ? 'coins' : 'coin');
        jar.current?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
        setTimeout(() => roll(total.current, before, before + add, 1300), 500);
        focusOn(after(watch));
        toast(
          add ? `${rupees(add)} in the jar` : 'Noted',
          was && id
            ? {
                label: 'Undo',
                run: () => putBack.mutate({ was, purchase: id }, { onSuccess: () => focusOn(watch.key) }),
              }
            : undefined,
        );
      },
    });
  };
  const drop = (watch: Watch) =>
    remove.mutate(watch.key, {
      onSuccess: ({ was }) => {
        focusOn(after(watch));
        toast(
          'Removed',
          was
            ? { label: 'Undo', run: () => putBack.mutate({ was }, { onSuccess: () => focusOn(watch.key) }) }
            : undefined,
        );
      },
    });

  const title = isPending
    ? 'My list'
    : !watches.length
      ? 'Nothing to watch yet'
      : ready
        ? ready === 1
          ? 'One is ready to buy'
          : `${ready} are ready to buy`
        : awake
          ? 'Still watching'
          : lost
            ? 'No price to see right now'
            : paused === watches.length
              ? 'All paused'
              : 'Nothing left to watch';
  if (error && !data) return <Broken error={error} retry={() => void refetch()} />;
  return (
    <Page
      title={tabTitle(PAGES['/list'].title)}
      weather={isPending || ready ? 'buy' : watches.length ? 'wait' : 'unsure'}
      top={
        <div className="wrap ph">
          <h1 className="big" tabIndex={-1}>
            {title}
          </h1>
          <p className="t">
            {watches.length
              ? ready
                ? `At or under the price you asked for${awake ? `. ${name} is still watching the rest.` : '. Get it before it climbs back up.'}`
                : !awake
                  ? lost
                    ? `${name} keeps trying. Until then, open a product to check its price yourself.`
                    : paused === watches.length
                      ? `${name} is having a nap. Press Resume to start watching again.`
                      : 'You heard about these already. Choose a price again to hear about the next drop.'
                  : `${name} is watching ${awake} ${awake === 1 ? 'product' : 'products'}. The fish is your price, and the paws show how close it is.`
              : isPending
                ? 'Fetching your list'
                : `Check a product, choose your price, and ${name} takes it from there.`}
          </p>
          {!isPending && !watches.length && (
            <>
              <Link className="btn solid" to="/">
                Check a price
              </Link>
              {!me?.signedIn && (
                <button type="button" className="txt" onClick={() => show('keep')}>
                  Open a list from another device
                </button>
              )}
            </>
          )}
          {/* The words above change height once the list is here, so the cat waits for that before it shows up */}
          <div className="edge" style={{ visibility: isPending ? 'hidden' : 'visible' }}>
            <CatSpot
              mood={ready ? 'happy' : awake ? 'listen' : lost ? 'puzzled' : 'asleep'}
              answer={ready || isPending ? 'buy' : watches.length ? 'wait' : 'unsure'}
            />
          </div>
        </div>
      }
    >
      {watches.length > 0 && (
        <section className="s tight">
          <h2 className="sr">Products</h2>
          <div className="wrap">
            {watches.map((watch) => (
              <Item
                key={watch.key}
                watch={watch}
                opening={opening === watch.key}
                buying={buy.isPending}
                onAsk={() => void ask(watch.key)}
                onPause={() => pause.mutate({ key: watch.key, paused: !watch.paused })}
                onRemove={() => drop(watch)}
                onAgain={() =>
                  put.mutate(
                    { key: watch.key, target: watch.target },
                    { onSuccess: () => toast(`Watching for ${rupees(watch.target)} again`) },
                  )
                }
                onGot={(at) => got(watch, at)}
              />
            ))}
          </div>
        </section>
      )}
      {!!data?.catches.length && (
        <section className="s soft slim">
          <div className="wrap">
            <h2 className="mid">Caught so far</h2>
            <ul className="catches">
              {data.catches.slice(0, 12).map((one) => (
                <li key={one.id} className={fresh.current.has(one.id) ? 'new' : ''}>
                  <Link to="/p/$key" params={{ key: one.key }}>
                    <Fish />
                    <span>
                      <b>{shortName(one.name)}</b> dropped to <b className="num">{rupees(one.price)}</b>
                      <small>
                        {ago(one.at)}. You asked for {rupees(one.target)}.
                      </small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {(watches.length > 0 || !!me?.signedIn) && (
        <section className={`s slim${watches.length && !data?.catches.length ? ' joined' : ''}`}>
          <div className="wrap two">
            <div>
              <h2 className="mid">Hear about it</h2>
              <p className="lead">One notification when a price gets there. Nothing else, ever.</p>
              <PushButton />
            </div>
            <div>
              <h2 className="mid">Keep your list</h2>
              <p className="lead">
                {me?.passkeys
                  ? 'Saved with a passkey. You can open it on any device.'
                  : "It belongs to this browser. Save it so you don't lose it."}
              </p>
              <button type="button" className="btn ghost" onClick={() => show('keep')}>
                {me?.passkeys ? 'Open it elsewhere' : 'Keep my list'}
              </button>
            </div>
          </div>
        </section>
      )}
      {isPending ? (
        <div className="loading" />
      ) : (
        <section className="s gold-f" ref={jar}>
          <div className="wrap two middle">
            <div>
              <h2>{data?.saved ? "You've saved" : 'Your savings jar'}</h2>
              {!!data?.saved && (
                // A new amount is a new element, so a count that is still running can't write over it
                <div className="sum num" ref={total} key={data.saved}>
                  {rupees(data.saved)}
                </div>
              )}
              <p className="lead">
                {data?.saved
                  ? "That's how far below the usual price you bought."
                  : data?.purchases.length
                    ? 'Nothing in it yet. What you bought cost its usual price.'
                    : 'Empty for now. Tap "I bought it" on a product, and the difference from its usual price drops in.'}
              </p>
              {!!data?.purchases.length && (
                <details>
                  <summary>What's in it ({data.purchases.length})</summary>
                  <ul className="buys">
                    {data.purchases.map((one) => (
                      <li key={one.id}>
                        <span>
                          {shortName(one.name)}
                          <small>
                            {rupees(one.price)}, usually {rupees(one.usual)}
                          </small>
                        </span>
                        <b className="num">{rupees(one.saved)}</b>
                        <button
                          type="button"
                          className="txt"
                          aria-label={`Remove ${shortName(one.name)}`}
                          onClick={() => undo.mutate(one.id)}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <Jar saved={data?.saved ?? 0} />
          </div>
        </section>
      )}
      {me?.signedIn && <Leave last={!me.passkeys && me.devices < 2 && !!(watches.length || data?.purchases.length)} />}
      {asking && <AskDialog key={asking.key} product={asking} named onClose={() => setAsking(null)} />}
    </Page>
  );
}

const STEPS = 8;
function Item({
  watch,
  opening,
  buying,
  onAsk,
  onPause,
  onRemove,
  onAgain,
  onGot,
}: {
  watch: Watch;
  opening: boolean;
  buying: boolean;
  onAsk: () => void;
  onPause: () => void;
  onRemove: () => void;
  onAgain: () => void;
  onGot: (at: Element) => void;
}) {
  const { name } = useSettings(),
    gap = watch.price - watch.target,
    ready = isReady(watch),
    lost = isLost(watch),
    near = gap <= 0 ? STEPS : Math.max(1, Math.min(STEPS - 1, Math.round(STEPS - (gap / watch.target) * 26)));
  return (
    <article className={`it${ready ? ' hit' : ''}${watch.paused ? ' off2' : ''}`}>
      <Link className="im" to="/p/$key" params={{ key: watch.key }} tabIndex={-1} aria-hidden="true">
        <Photo src={watch.image} px={200} />
      </Link>
      <div>
        <h3>
          <Link to="/p/$key" params={{ key: watch.key }} id={`item-${watch.key}`}>
            {shortName(watch.name)}
          </Link>
        </h3>
        <div className="p num">{rupees(watch.price)}</div>
        <small>
          <ShopLogo of={watch.shopName} px={20} /> {watch.shopName}
          {watch.price < watch.start
            ? `, ${rupees(watch.start - watch.price)} less than when you added it`
            : watch.price > watch.start
              ? `, ${rupees(watch.price - watch.start)} more than when you added it`
              : ''}
        </small>
        {age(watch) > 2 && <small>Price from {ago(watch.checkedAt)}</small>}
      </div>
      <div className="g">
        {lost ? (
          <p>
            {name} can't read this price right now.{' '}
            <Link to="/p/$key" params={{ key: watch.key }}>
              Open it to check.
            </Link>
          </p>
        ) : (
          <>
            <b>
              {watch.paused
                ? 'Paused'
                : ready
                  ? 'Caught it!'
                  : gap <= 0
                    ? watch.inStock
                      ? 'It got there a while ago'
                      : 'At your price, but sold out'
                    : watch.caught
                      ? 'It got there, then went back up'
                      : `${rupees(gap)} to go`}
            </b>
            <div className="trail" aria-hidden="true">
              {Array.from({ length: STEPS }, (_, i) => (
                <span key={i} className={i < near ? 'on' : ''} style={{ ['--i' as string]: i }}>
                  <Paw />
                </span>
              ))}
              <Fish className="fi" />
            </div>
          </>
        )}
        <span className="mute">Your price {rupees(watch.target)}</span>
        {!ready && !lost && watch.elsewhere && (
          <Link className="less" to="/p/$key" params={{ key: watch.key }}>
            {rupees(watch.elsewhere.price)} at {watch.elsewhere.shop} now
          </Link>
        )}
      </div>
      <div className="r">
        {ready && (
          <>
            <a className="btn solid small" href={watch.url} target="_blank" rel="noopener noreferrer">
              <ShopLogo of={watch.shopName} px={24} />
              Buy at {watch.shopName}
            </a>
            <button
              type="button"
              className="btn ghost small"
              disabled={buying}
              onClick={(event) => onGot(event.currentTarget)}
            >
              I bought it
            </button>
          </>
        )}
        {gap <= 0 && !ready && !lost && !watch.paused && (
          <Link className="btn ghost small" to="/p/$key" params={{ key: watch.key }}>
            Look again
          </Link>
        )}
        {watch.caught && gap > 0 && (
          <button type="button" className="btn ghost small" onClick={onAgain}>
            Watch again
          </button>
        )}
        {/* Not disabled while it loads, or it would lose the focus that should come back here after the dialog */}
        <button type="button" className="txt" aria-disabled={opening} onClick={onAsk}>
          {opening ? 'One moment' : 'Change price'}
        </button>
        {!ready && !watch.caught && (
          <button type="button" className="txt" onClick={onPause}>
            {watch.paused ? 'Resume' : 'Pause'}
          </button>
        )}
        <button type="button" className="txt" onClick={onRemove}>
          Remove
        </button>
      </div>
    </article>
  );
}
/** `last` says that no other device and no passkey can open this list, so signing out would lose it. */
function Leave({ last }: { last: boolean }) {
  const [asked, setAsked] = useState<'out' | 'delete' | null>(null),
    // After "no", the button that asked gets the focus again
    [back, setBack] = useState<'out' | 'delete' | null>(null),
    [busy, setBusy] = useState(false);
  const stay = () => {
    setBack(asked);
    setAsked(null);
  };
  const leave = async (path: string, body: object, done: string) => {
    setBusy(true);
    try {
      // This device shouldn't keep hearing about a list it no longer has. But only once it's really gone from here
      const push = await subscribed().catch(() => null);
      await call(path, { body: { ...body, ...(push && { endpoint: push.endpoint }) } });
      await push?.unsubscribe().catch(() => {});
      setAsked(null);
      setBack(null);
      client.removeQueries({ queryKey: ['list'] });
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['list'] });
      toast(done);
    } catch (problem) {
      toast(problemOf(problem).error);
    }
    setBusy(false);
  };
  const signOut = () => void leave('/sign-out', {}, 'Signed out on this device');
  return (
    <section className="s slim">
      <div className="wrap row quiet">
        {asked === 'out' && last ? (
          <Fragment key="out">
            <p>Sign out? This list isn't saved anywhere else, so nobody could open it again.</p>
            <button type="button" className="btn ghost small" onClick={() => show('keep')}>
              Keep my list
            </button>
            <button type="button" className="txt" disabled={busy} onClick={signOut}>
              Sign out anyway
            </button>
            <button type="button" className="txt" autoFocus onClick={stay}>
              Stay
            </button>
          </Fragment>
        ) : asked === 'delete' ? (
          // The keys keep React from turning "Delete everything" into "Yes" under a finger that is still on Enter
          <Fragment key="sure">
            <p>This deletes your list, alerts and savings from our side, for good.</p>
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => void leave('/forget', { sure: true }, 'All deleted')}
            >
              Yes, delete it all
            </button>
            <button type="button" className="txt" autoFocus onClick={stay}>
              Keep it
            </button>
          </Fragment>
        ) : (
          <Fragment key="no">
            <button
              type="button"
              className="txt"
              disabled={busy}
              autoFocus={back === 'out'}
              onClick={() => (last ? setAsked('out') : signOut())}
            >
              Sign out here
            </button>
            <button type="button" className="txt" autoFocus={back === 'delete'} onClick={() => setAsked('delete')}>
              Delete everything
            </button>
          </Fragment>
        )}
      </div>
    </section>
  );
}
