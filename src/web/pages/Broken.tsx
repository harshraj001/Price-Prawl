import { Link } from '@tanstack/react-router';
import { tabTitle } from '../../shared/pages';
import { headline, problemOf } from '../lib/api';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';
import { Town } from './Missing';

/** Shown when the server can't answer, with a way to ask again, or when something fails that nobody planned for. */
export function Broken({ error, retry }: { error: unknown; retry?: () => void }) {
  const { name } = useSettings(),
    problem = problemOf(error),
    missing = problem.code === 'not-found',
    offline = !navigator.onLine;
  const words = (
    <>
      <h1 className="big">{missing ? `${name} lost the trail` : headline(problem, name)}</h1>
      <p className="t">{problem.error}</p>
      <div className="acts">
        {missing ? (
          <Link to="/" className="btn solid">
            Check something else
          </Link>
        ) : (
          <>
            <button type="button" className="btn solid" onClick={retry ?? (() => location.reload())}>
              Try again
            </button>
            <Link to="/" className="btn">
              Check something else
            </Link>
          </>
        )}
      </div>
    </>
  );
  return (
    <Page
      title={tabTitle(missing ? 'Not found' : offline ? 'Offline' : 'Something went wrong')}
      weather="unsure"
      top={
        retry ? (
          <>
            <div className="wrap ph over">{words}</div>
            <Town />
          </>
        ) : (
          // The street may be the very thing that failed
          <div className="wrap ph">
            {words}
            <div className="edge">
              <CatSpot mood="puzzled" answer="unsure" />
            </div>
          </div>
        )
      }
    >
      {!retry && <div className="tall" />}
    </Page>
  );
}
