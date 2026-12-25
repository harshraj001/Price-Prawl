import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { dealsQuery } from '../lib/api';
import { burst, buzz, chime, middle } from '../lib/joy';
import { useCalm, useSettings } from '../lib/settings';
import { DealCard, Waiting } from '../ui/Cards';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';
import { Broken } from './Broken';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
export function Deals() {
  const { name } = useSettings(),
    calm = useCalm(),
    { data, isPending, error, refetch } = useQuery(dealsQuery),
    navigate = useNavigate(),
    { kind, by: order = 'off' } = useSearch({ strict: false }) as { kind?: string; by?: 'price' },
    [lit, setLit] = useState<string | null>(null),
    [won, setWon] = useState<string | null>(null),
    picking = useRef(0),
    runs = useRef(0),
    grid = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => ['All', ...new Set((data?.deals ?? []).map((deal) => deal.group))], [data]),
    group = kind && groups.includes(kind) ? kind : 'All',
    shown = useMemo(
      () =>
        (data?.deals ?? [])
          .filter((deal) => group === 'All' || deal.group === group)
          .sort((a, b) => (order === 'off' ? b.off - a.off : a.price - b.price)),
      [data, group, order],
    );

  // Kept in the address, so Back finds it as it was
  const arrange = (nextKind: string, nextOrder: 'off' | 'price') => {
    stop();
    void navigate({
      to: '/deals',
      search: { ...(nextKind !== 'All' && { kind: nextKind }), ...(nextOrder === 'price' && { by: nextOrder }) },
      replace: true,
      resetScroll: false,
      viewTransition: false,
    });
  };

  // Whatever was running has other cards under it now, or none at all
  const stop = () => {
    picking.current = 0;
    setLit(null);
    setWon(null);
  };
  useEffect(
    () => () => {
      picking.current = 0;
    },
    [],
  );
  /** Runs along the cards like a wheel of fortune, slower and slower, then lands on one. */
  const choose = async () => {
    if (picking.current || !shown.length) return;
    const mine = (picking.current = ++runs.current);
    setWon(null);
    const end = shown[Math.floor(Math.random() * shown.length)]!,
      smooth: ScrollBehavior = calm ? 'auto' : 'smooth';
    grid.current?.scrollIntoView({ behavior: smooth, block: 'start' });
    if (!calm) {
      const around = Math.min(shown.length, 8);
      for (let i = 0; i < 14; i++) {
        setLit(shown[i % around]!.key);
        buzz(5);
        chime('tap');
        await pause(70 + i * i * 1.6);
        if (picking.current !== mine) return;
      }
    }
    setLit(null);
    setWon(end.key);
    const card = grid.current?.querySelector(`[data-key="${end.key}"]`);
    card?.scrollIntoView({ behavior: smooth, block: 'center' });
    await pause(calm ? 0 : 450);
    if (picking.current !== mine) return;
    if (card?.isConnected) {
      burst(middle(card), ['fish', 'heart'], 14);
      chime('win');
      toast(`${name} picked this one`);
    }
    picking.current = 0;
  };
  if (error && !data) return <Broken error={error} retry={() => void refetch()} />;
  return (
    <Page
      title={tabTitle(PAGES['/deals'].title)}
      weather="buy"
      top={
        <div className="wrap ph">
          <h1 className="big">Cheaper than usual today</h1>
          <p className="t">Every drop is measured against the product's own normal price.</p>
          <button type="button" className="btn gold" onClick={() => void choose()}>
            Let {name} pick
          </button>
          <div className="edge">
            <CatSpot mood={won ? 'happy' : 'listen'} />
          </div>
        </div>
      }
    >
      <section className="s tight">
        <div className="wrap">
          <div className="chips" role="group" aria-label="Kind">
            {groups.map((label) => (
              <button type="button" key={label} aria-pressed={label === group} onClick={() => arrange(label, order)}>
                {label}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Order">
            <button type="button" aria-pressed={order === 'off'} onClick={() => arrange(group, 'off')}>
              Biggest drop
            </button>
            <button type="button" aria-pressed={order === 'price'} onClick={() => arrange(group, 'price')}>
              Lowest price
            </button>
          </div>
          <h2 className="sr">Deals</h2>
          <div className="grid" ref={grid}>
            {isPending ? (
              <Waiting />
            ) : (
              shown.map((deal) => (
                <DealCard
                  deal={deal}
                  key={deal.key}
                  className={deal.key === lit ? 'lit' : deal.key === won ? 'won' : ''}
                />
              ))
            )}
          </div>
          {data && data.at > 0 && (
            <p className="cap">
              Prices read {new Date(data.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}. Open
              one to see its price now.
            </p>
          )}
        </div>
      </section>
    </Page>
  );
}
