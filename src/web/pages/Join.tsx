import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { call, client, problemOf } from '../lib/api';
import { sampleStreet } from '../lib/roofs';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';

/** Where the QR code lands. It asks before joining, so a link alone can't swap someone's list. */
export function Join() {
  const { name } = useSettings(),
    navigate = useNavigate(),
    [code] = useState(() =>
      location.hash
        .slice(1)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8),
    ),
    [busy, setBusy] = useState(false),
    [problem, setProblem] = useState('');
  const join = async () => {
    setBusy(true);
    try {
      await call('/move/use', { body: { code } });
      await client.invalidateQueries({ queryKey: ['me'] });
      await client.invalidateQueries({ queryKey: ['list'] });
      toast('This device now has your list');
      await navigate({ to: '/list', replace: true });
    } catch (error) {
      setProblem(problemOf(error).error);
      setBusy(false);
    }
  };
  const bad = code.length < 8 || !!problem;
  return (
    <Page
      title={tabTitle(PAGES['/join'].title)}
      weather={bad ? 'unsure' : 'buy'}
      top={
        <>
          <div className="wrap ph over">
            <h1 className="big">{bad ? "That code didn't work" : 'Open this list here?'}</h1>
            <p className="t">
              {bad
                ? problem || 'It looks incomplete. Scan it again from your other device.'
                : `${name} will watch the same products on both devices. Anything already saved here comes along.`}
            </p>
            {bad ? (
              <Link className="btn solid" to="/list">
                Go to my list
              </Link>
            ) : (
              <button type="button" className="btn gold" disabled={busy} onClick={() => void join()}>
                {busy ? 'One moment' : 'Open my list'}
              </button>
            )}
          </div>
          <CityView data={sampleStreet()} answer={bad ? 'unsure' : 'buy'} className="home" />
          <div className="wrap town">
            <div className="edge">
              <CatSpot mood={bad ? 'puzzled' : 'listen'} answer={bad ? 'unsure' : 'buy'} />
            </div>
          </div>
        </>
      }
    />
  );
}
