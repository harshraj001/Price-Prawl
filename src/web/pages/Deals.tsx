import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { dealsQuery, problemOf } from '../lib/api';
import { burst, buzz, chime, middle } from '../lib/joy';
import { useCalm, useSettings } from '../lib/settings';
import { DealCard, Waiting } from '../ui/Cards';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
export function Deals() {
  const { name } = useSettings(),
    calm = useCalm(),
    { data, isPending, error } = useQuery(dealsQuery),
    [group, setGroup] = useState('All'),
    [order, setOrder] = useState<'off' | 'price'>('off'),
    [lit, setLit] = useState<string | null>(null),
    [won, setWon] = useState<string | null>(null),
    picking = useRef(false),
    grid = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => ['All', ...new Set((data?.deals ?? []).map((deal) => deal.group))], [data]),
    shown = useMemo(
      () =>
        (data?.deals ?? [])
          .filter((deal) => group === 'All' || deal.group === group)
          .sort((a, b) => (order === 'off' ? b.off - a.off : a.price - b.price)),
      [data, group, order],
    );

  /** Runs along the cards like a wheel of fortune, slower and slower, then lands on one. */
  const choose = async () => {
    if (picking.current || !shown.length) return;
    picking.current = true;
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
      }
    }
    setLit(null);
    setWon(end.key);
    const card = grid.current?.querySelector(`[data-key="${end.key}"]`);
    card?.scrollIntoView({ behavior: smooth, block: 'center' });
    await pause(calm ? 0 : 450);
    if (card?.isConnected) {
      burst(middle(card), ['fish', 'heart'], 14);
      chime('win');
      toast(`${name} picked this one`);
    }
    picking.current = false;
  };
  return (
    <Page
      title="Cheaper than usual today | Price-Prawl"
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
          {error ? (
            <p className="lead">{problemOf(error).error}</p>
          ) : (
            <>
              <div className="chips" role="group" aria-label="Kind">
                {groups.map((label) => (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={label === group}
                    onClick={() => {
                      setGroup(label);
                      setWon(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="seg" role="group" aria-label="Order">
                <button type="button" aria-pressed={order === 'off'} onClick={() => setOrder('off')}>
                  Biggest drop
                </button>
                <button type="button" aria-pressed={order === 'price'} onClick={() => setOrder('price')}>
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
                  Prices read {new Date(data.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.
                  Open one to see its price now.
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </Page>
  );
}
