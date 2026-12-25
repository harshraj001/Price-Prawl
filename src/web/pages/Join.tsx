import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { PAGES, tabTitle } from '../../shared/pages';
import { ApiError, meQuery, problemOf } from '../lib/api';
import { sampleStreet } from '../lib/roofs';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { CodeForm, codeIn, oldList, openList } from '../ui/CodeForm';
import { Page } from '../ui/Shell';

/** Where the QR code lands. It asks before joining, so a link alone can't swap someone's list. */
export function Join() {
  // Read from the router, because a second code in the same tab only changes the part after the #
  const code = codeIn(useRouterState({ select: ({ location }) => location.hash }));
  return <Open code={code} key={code} />;
}
function Open({ code }: { code: string }) {
  const { name } = useSettings(),
    navigate = useNavigate(),
    { data: me } = useQuery(meQuery),
    [busy, setBusy] = useState(false),
    [bad, setBad] = useState(code.length < 8),
    [problem, setProblem] = useState('');
  const done = () => navigate({ to: '/list', replace: true });
  const join = async () => {
    setBusy(true);
    try {
      await openList(code);
      await done();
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
            <h1 className="big">
              {!code ? 'Open your list here' : bad ? "That code didn't work" : 'Open this list here?'}
            </h1>
            <p className="t" role="status">
              {problem
                ? problem
                : !code
                  ? 'On the device that has your list, open My list and ask for a code. Then type it here.'
                  : bad
                    ? 'It looks incomplete. Scan it again from your other device, or type it here.'
                    : `${name} will watch the same products on both devices. ${oldList(me)}`}
            </p>
            {bad ? (
              <>
                <CodeForm label="Code from your other device" onDone={() => void done()} />
                <Link className="txt" to="/list">
                  Go to my list
                </Link>
              </>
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
