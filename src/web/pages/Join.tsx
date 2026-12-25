import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { ApiError, call, client, meQuery, problemOf } from '../lib/api';
import { followList } from '../lib/push';
import { sampleStreet } from '../lib/roofs';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { Page } from '../ui/Shell';
import { toast } from '../ui/toast';

/** Where the QR code lands. It asks before joining, so a link alone can't swap someone's list. */
export function Join() {
  // Read from the router, because a second code in the same tab only changes the part after the #
  const code = useRouterState({ select: ({ location }) => location.hash })
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return <Open code={code} key={code} />;
}
function Open({ code }: { code: string }) {
  const { name } = useSettings(),
    navigate = useNavigate(),
    { data: me } = useQuery(meQuery),
    [busy, setBusy] = useState(false),
    [bad, setBad] = useState(code.length < 8),
    [problem, setProblem] = useState('');
  const join = async () => {
    setBusy(true);
    try {
      await call('/move/use', { body: { code } });
      await followList();
      await client.invalidateQueries({ queryKey: ['me'] });
      await client.invalidateQueries({ queryKey: ['list'] });
      toast('This device now has your list');
      await navigate({ to: '/list', replace: true });
    } catch (error) {
      setProblem(problemOf(error).error);
      // With no answer at all, the code may still be good
      if (error instanceof ApiError && error.status < 500 && error.status !== 429) setBad(true);
      setBusy(false);
    }
  };
  return (
    <Page
      title={tabTitle(PAGES['/join'].title)}
      weather={bad ? 'unsure' : 'buy'}
      top={
        <>
          <div className="wrap ph over">
            <h1 className="big">{bad ? "That code didn't work" : 'Open this list here?'}</h1>
            <p className="t" role="status">
              {problem
                ? problem
                : bad
                  ? 'It looks incomplete. Scan it again from your other device.'
                  : `${name} will watch the same products on both devices. ${me?.passkeys ? 'The list that is here now stays safe with its passkey.' : 'Anything already saved here comes along.'}`}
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
