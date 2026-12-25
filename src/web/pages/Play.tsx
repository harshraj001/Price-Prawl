import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { rupees, showDay, today } from '../../shared/days';
import { shortName } from '../../shared/names';
import type { Daily, DailyRound } from '../../shared/types';
import { call, dailyQuery } from '../lib/api';
import { burst, buzz, middle } from '../lib/joy';
import {
  CAUGHT,
  countDay,
  daysInARow,
  keepGoing,
  read,
  scoreOf,
  scoresSoFar,
  streetOf,
  untilTomorrow,
  write,
} from '../lib/pounce';
import { acrossOf } from '../lib/roofs';
import { useCalm, useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import type { Rooftops } from '../scene/city/live';
import { CatSpot } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { Paw } from '../ui/icons';
import { Photo } from '../ui/Photo';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';
import { Broken } from './Broken';

const RUN = 9500,
  SAVED = 'prawl-game';
interface Played {
  day: number;
  scores: number[];
  better: number | null;
  /** How many people had played, with this one. Missing until the score has been sent. */
  plays?: number;
}
const load = (): Played | null => read<Played>(SAVED);
const keep = (played: Played) => write(SAVED, played);
const sending = new Map<number, Promise<Played | null>>();
/** One request at a time, or somebody who leaves and comes back meanwhile would count twice. */
const sendScore = (played: Played): Promise<Played | null> => {
  const already = sending.get(played.day);
  if (already) return already;
  const sent = call<{ better: number; plays: number }>('/daily', {
    body: { day: played.day, score: played.scores.reduce((sum, score) => sum + score, 0) },
  })
    .then(
      ({ better, plays }) => {
        const result = { ...played, plays, better: plays > 1 ? better : null };
        if (load()?.day === played.day) keep(result); // they may have played the next day's by now
        return result;
      },
      () => null,
    )
    .finally(() => sending.delete(played.day));
  sending.set(played.day, sent);
  return sent;
};
const average = (scores: number[]): number =>
  Math.round(scores.reduce((sum, score) => sum + score, 0) / Math.max(1, scores.length));
const rank = (score: number): string =>
  score >= 90 ? 'Rooftop legend' : score >= 70 ? 'Alley cat' : score >= 45 ? 'House cat' : 'Sleepy kitten';
const cheer = (score: number): string =>
  score >= 97 ? 'Perfect!' : score >= 70 ? 'Nice catch!' : score >= CAUGHT ? 'Close!' : 'Missed it!';

export function Play() {
  const { data: latest, isPending, error, refetch } = useQuery(dailyQuery),
    [played, setPlayed] = useState(load),
    [again, setAgain] = useState(false),
    // A game that has begun stays the same until it's over, even if a new day begins meanwhile
    [begun, setBegun] = useState<Daily | null>(null),
    data = begun ?? latest,
    done = !!data && played?.day === data.day && played.scores.length === data.rounds.length;
  // Sends the score, and tries again later if that didn't work
  const unsent = played?.scores.length && played.plays === undefined && played.better === null ? played : null;
  useEffect(() => {
    if (!unsent || (unsent.day !== latest?.day && Math.abs(unsent.day - today()) > 1)) return;
    let gone = false;
    const send = () =>
      void sendScore(unsent).then((sent) => {
        if (sent && !gone) setPlayed(sent);
      });
    send();
    addEventListener('online', send);
    return () => {
      gone = true;
      removeEventListener('online', send);
    };
  }, [unsent, latest?.day]);
  if (error && !data) return <Broken error={error} retry={() => void refetch()} />;
  if (isPending || !data?.rounds.length)
    return (
      <Page
        title={tabTitle(PAGES['/play'].title)}
        weather="buy"
        top={
          <div className="wrap ph">
            <h1 className="big">Pounce!</h1>
            <p className={`t${isPending ? ' working' : ''}`}>
              {isPending ? "Setting up today's roofs" : "Today's game isn't ready yet. Try again in a few minutes."}
            </p>
            <div className="edge">
              <CatSpot mood={isPending ? 'listen' : 'asleep'} />
            </div>
          </div>
        }
      >
        <div className={isPending ? 'loading' : 'tall'} />
      </Page>
    );
  if (done && !again)
    return (
      <Result
        number={data.number}
        names={data.rounds.map((round) => shortName(round.name, 40))}
        played={played}
        onAgain={() => {
          setBegun(data); // or tomorrow's game could come in as a replay of this one
          setAgain(true);
        }}
        onNew={latest && latest.day > data.day && latest.rounds.length ? () => setBegun(null) : null}
        onDue={() => void refetch()}
      />
    );
  return (
    <Game
      key={`${again ? 'again' : 'first'}-${data.day}`}
      rounds={data.rounds}
      number={data.number}
      before={again ? [] : scoresSoFar(data.day, data.rounds.length)}
      onBegin={() => setBegun(data)}
      onScore={(scores) => {
        if (again) return;
        if (scores.length < data.rounds.length) keepGoing({ day: data.day, scores });
        else {
          keep({ day: data.day, scores, better: null });
          countDay(data.day);
          keepGoing(null);
        }
      }}
      onEnd={(scores) => {
        if (again) {
          toast(`${average(scores)}% this time. Your first score is the one that counts.`);
          setAgain(false);
          return;
        }
        setPlayed({ day: data.day, scores, better: null });
      }}
    />
  );
}

type Stage = 'ready' | 'running' | 'landed';
function Game({
  rounds,
  number,
  before,
  onBegin,
  onScore,
  onEnd,
}: {
  rounds: DailyRound[];
  number: number;
  /** Rounds played before the page was left. The game goes on after them. */
  before: number[];
  onBegin: () => void;
  onScore: (scores: number[]) => void;
  onEnd: (scores: number[]) => void;
}) {
  const { name } = useSettings(),
    calm = useCalm(),
    [cat, setCat] = useState<'coming' | 'here' | 'lost'>('coming'),
    [attempt, setAttempt] = useState(0),
    changed = useRef(0),
    [round, setRound] = useState(before.length),
    [stage, setStage] = useState<Stage>('ready'),
    [scores, setScores] = useState(before),
    [told, setTold] = useState({ title: 'Pounce!', text: '' }),
    [side, setSide] = useState(''),
    city = useRef<Rooftops | null>(null),
    live = useRef<HTMLDivElement>(null),
    aloud = useRef<HTMLParagraphElement>(null),
    spoken = useRef(0),
    button = useRef<HTMLButtonElement>(null);
  const now = rounds[round]!,
    called = shortName(now.name, 44),
    last = round === rounds.length - 1,
    street = useMemo(() => streetOf(now, acrossOf(innerWidth)), [now]);

  const tell = useCallback(
    (x: number) => {
      const { day, price } = street.at(x);
      if (live.current) live.current.innerHTML = `<b class="num">${rupees(price)}</b><span>${showDay(day)}</span>`;
      // For a screen reader: about as often as it can say a price
      if (aloud.current && performance.now() - spoken.current > 1100) {
        spoken.current = performance.now();
        aloud.current.textContent = rupees(price);
      }
    },
    [street],
  );
  const land = useCallback(
    (late: boolean) => {
      const roofs = city.current;
      if (!roofs) return;
      roofs.pounce();
      roofs.showFish = true;
      roofs.liftMist();
      const { day, price: paid } = street.at(roofs.catX),
        score = scoreOf(now, paid),
        next = [...scores, score];
      setScores(next);
      onScore(next);
      setStage('landed');
      if (aloud.current) aloud.current.textContent = '';
      setSide(roofs.catX > 0.5 ? ' left' : ' right'); // keep the picture off the cat
      buzz([15, 30, 25]);
      play('pounce');
      setTimeout(
        () => play(score >= 97 ? 'perfect' : score >= 70 ? 'nice' : score >= CAUGHT ? 'nearly' : 'missed'),
        340,
      );
      setTold({
        title: cheer(score),
        text:
          paid <= now.low
            ? `${rupees(paid)} on ${showDay(day)}. That's the lowest it got.`
            : `${late ? 'You waited until the end and paid' : 'You paid'} ${rupees(paid)}. The lowest was ${rupees(now.low)}, ${rupees(paid - now.low)} less.`,
      });
      if (score >= CAUGHT) {
        const box = roofs.canvas.getBoundingClientRect();
        burst([box.left + roofs.catX * box.width, box.top + roofs.catTop + 30], ['fish', 'heart', 'star'], 18);
      }
      if (calm) {
        roofs.still = true; // it only moved for the run
        roofs.stop();
      }
      if (!roofs.running) roofs.draw(0);
    },
    [street, now, calm, scores, onScore],
  );
  useEffect(() => {
    changed.current = performance.now();
    if (stage !== 'running') return;
    // Paws in twos, closer and closer together as the street runs out
    let step = 0,
      timer = 0;
    const from = performance.now() + 450,
      run = () => {
        const part = Math.max(0, Math.min(1, (performance.now() - from) / RUN));
        play(step % 4 < 2 ? 'plaster' : 'wood', { loud: 0.7 + part * 0.3, pitch: 0.94 + part * 0.14 });
        timer = window.setTimeout(run, (step++ % 2 ? 1.35 : 0.65) * (190 - 75 * part));
      };
    timer = window.setTimeout(run, 450);
    return () => clearTimeout(timer);
  }, [stage]);
  const act = useCallback(() => {
    const roofs = city.current;
    // The second half of a double tap was meant for the button that was there before
    if (performance.now() - changed.current < 400) return;
    if (stage === 'ready') {
      if (cat === 'lost') {
        setCat('coming');
        setAttempt((before) => before + 1);
        return;
      }
      if (!roofs || cat !== 'here') return;
      roofs.still = false;
      roofs.start();
      setStage('running');
      play('ready');
      onBegin();
      spoken.current = 0;
      roofs.onStep = tell;
      roofs.dash(RUN, () => land(true));
      tell(0);
    } else if (stage === 'running') land(false);
    else if (last) {
      play(average(scores) >= 45 ? 'finale' : 'lullaby');
      onEnd(scores);
    } else {
      roofs?.leave();
      if (roofs) roofs.showFish = false;
      setRound(round + 1);
      setStage('ready');
      setSide('');
      setTold({ title: 'Pounce!', text: '' });
    }
  }, [stage, cat, last, round, scores, land, tell, onBegin, onEnd]);
  useEffect(() => {
    if (stage === 'ready' && cat === 'here') city.current?.getReady();
  }, [stage, cat, round]);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (
        event.code === 'Space' &&
        !event.repeat &&
        (event.target === document.body || event.target === document.getElementById('main'))
      ) {
        event.preventDefault();
        act();
      }
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [act]);
  const ready = useCallback((roofs: Rooftops | null, came?: boolean) => {
    city.current = roofs;
    setCat(came === undefined ? 'coming' : came ? 'here' : 'lost');
    if (roofs) {
      roofs.showFish = false;
      roofs.draw(0);
    }
  }, []);

  return (
    <Page
      title={tabTitle(`Pounce #${number}`)}
      weather="buy"
      top={
        <>
          <div className="wrap game">
            <h1>{told.title}</h1>
            <p role="status">
              {told.text ||
                (cat === 'lost' && `${name} couldn't get up here. Check your connection and try again.`) || (
                  <>
                    {round ? `Round ${round + 1}: ` : 'Half a year of real prices lies ahead in the mist. First up: '}
                    {called}
                    {called.endsWith('…') ? '' : '.'} Tap when you think the price is at its lowest.
                  </>
                )}
            </p>
            <div className="paws" role="img" aria-label={`Round ${round + 1} of ${rounds.length}`}>
              {rounds.map((_, i) => (
                <i key={i} className={i < scores.length ? (scores[i]! >= CAUGHT ? 'on' : 'miss') : ''}>
                  <Paw />
                </i>
              ))}
            </div>
          </div>
          <div
            className={stage === 'landed' ? 'arena landed' : 'arena'}
            onClick={() => {
              if (stage === 'ready') act(); // not on touch, which may be the start of a scroll
            }}
            onPointerDown={(event) => {
              if (stage === 'running') {
                event.preventDefault();
                act();
              }
            }}
          >
            <CityView data={street.city} answer="buy" cat grow={round} onReady={ready} key={attempt} />
            <div
              className={`ticker${stage === 'running' ? ' on' : ''}`}
              style={{ ['--longest' as string]: rupees(now.high).length }}
              ref={live}
              aria-hidden="true"
            />
            <p className="sr" aria-live="assertive" ref={aloud} />
            {now.image && stage !== 'running' && (
              <div className={`prize${side}`}>
                <Photo src={now.image} px={200} now />
              </div>
            )}
          </div>
          <div className="play">
            <button
              type="button"
              ref={button}
              className="btn gold"
              disabled={stage === 'ready' && cat === 'coming'}
              onKeyDown={(event) => {
                if (event.repeat) event.preventDefault(); // a held key isn't many presses
              }}
              onClick={act}
            >
              {stage === 'ready' && cat !== 'here'
                ? cat === 'lost'
                  ? 'Try again'
                  : 'Getting ready'
                : stage === 'ready'
                  ? round
                    ? 'Go'
                    : 'Start'
                  : stage === 'running'
                    ? 'Pounce!'
                    : last
                      ? 'See my score'
                      : 'Next round'}
            </button>
          </div>
        </>
      }
    >
      <Lesson />
    </Page>
  );
}

function Result({
  number,
  names,
  played,
  onAgain,
  onNew,
  onDue,
}: {
  number: number;
  /** Of the products, in the order of the rounds. */
  names: string[];
  played: Played;
  onAgain: () => void;
  /** Set once the next day's game is there. */
  onNew: (() => void) | null;
  /** Called while the next day's game should be there and isn't. */
  onDue: () => void;
}) {
  const score = average(played.scores),
    [now, setNow] = useState(Date.now),
    due = today(now) > played.day,
    streak = daysInARow(played.day),
    inARow = streak > 1 ? `${streak} days in a row` : '',
    ask = useRef(onDue),
    card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (score >= 45 && card.current) {
      const timer = setTimeout(
        () => card.current && burst(middle(card.current), ['fish', 'coin', 'heart'], 22, 1.3),
        350,
      );
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [score]);
  ask.current = onDue;
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
      if (due && !onNew) ask.current();
    }, 20_000);
    return () => clearInterval(timer);
  }, [due, onNew]);
  const share = async () => {
    const paws = played.scores.map((one) => (one >= 97 ? '🐟' : one >= CAUGHT ? '🐾' : '💤')).join(''),
      text = [`PricePrawl Pounce #${number}: ${score}%`, paws, inARow, `${location.origin}/play`]
        .filter(Boolean)
        .join('\n');
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        play('copy');
        toast('Score copied');
      }
    } catch {
      /* they changed their mind */
    }
  };
  return (
    <Page
      title={tabTitle(`${score}% in Pounce #${number}`)}
      weather="buy"
      top={
        <div className="wrap game end">
          <div className="score" ref={card}>
            <CatSpot mood={score >= 45 ? 'happy' : 'asleep'} />
            <div>
              <h1 className="sum num">{score}%</h1>
              <b>{rank(score)}</b>
              <p>
                You caught {score}% of the possible savings in {played.scores.length} rounds.
                {played.better
                  ? played.better === 100
                    ? ' The best score so far today.'
                    : ` Better than ${played.better}% of today's players.`
                  : played.plays === 1
                    ? " You're the first to play today."
                    : ''}
              </p>
              <ol className="bars">
                {played.scores.map((one, i) => (
                  <li key={i}>
                    <span>{names[i]}</span>
                    <i style={{ width: `${one}%` }} />
                    <b className="num">{one}%</b>
                  </li>
                ))}
              </ol>
            </div>
          </div>
          <div className="row center">
            <button type="button" className="btn gold" onClick={() => void share()}>
              Share my score
            </button>
            <button type="button" className="btn ghost" onClick={onNew ?? onAgain}>
              {onNew ? "Play today's game" : 'Play again'}
            </button>
          </div>
          <p className="next">
            {inARow && <b>{inARow}. </b>}
            {onNew
              ? 'A new game is ready.'
              : due
                ? 'The next game is on its way.'
                : `Next game in ${untilTomorrow(now)}.`}
          </p>
        </div>
      }
    >
      <Lesson />
    </Page>
  );
}
function Lesson() {
  const { name } = useSettings();
  return (
    <section className="s">
      <div className="wrap ends">
        <div>
          <h2>What this teaches</h2>
          <p className="lead">
            Prices jump around more than the "sale" stickers suggest, and nobody can see the next drop coming. That's
            why {name} watches for you.
          </p>
        </div>
        <Link className="btn solid" to="/">
          Check a real product
        </Link>
      </div>
    </section>
  );
}
