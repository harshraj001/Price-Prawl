import { Link } from '@tanstack/react-router';
import { tabTitle } from '../../shared/pages';
import { problemOf } from '../lib/api';
import { useSettings } from '../lib/settings';
import { CatSpot } from '../ui/CatSpot';
import { Page } from '../ui/Shell';

/** Shown when something fails that nobody planned for, or when the server can't answer. */
export function Broken({ error, retry = () => location.reload() }: { error: unknown; retry?: () => void }) {
  const { name } = useSettings(),
    { code, error: words } = problemOf(error),
    missing = code === 'not-found',
    offline = !navigator.onLine;
  return (
    <Page
      title={tabTitle(missing ? 'Not found' : offline ? 'Offline' : 'Something went wrong')}
      weather="unsure"
      top={
        <div className="wrap ph">
          <h1 className="big">
            {missing ? `${name} lost the trail` : offline ? 'No signal up here' : `${name} knocked something over`}
          </h1>
          <p className="t">{words}</p>
          <div className="acts">
            {missing ? (
              <Link to="/" className="btn solid">
                Check something else
              </Link>
            ) : (
              <>
                <button type="button" className="btn solid" onClick={retry}>
                  Try again
                </button>
                <Link to="/" className="btn">
                  Check something else
                </Link>
              </>
            )}
          </div>
          <div className="edge">
            <CatSpot mood="puzzled" answer="unsure" />
          </div>
        </div>
      }
    >
      <div className="tall" />
    </Page>
  );
}
