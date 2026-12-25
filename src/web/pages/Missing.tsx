import { Link } from '@tanstack/react-router';
import { tabTitle } from '../../shared/pages';
import { sampleStreet } from '../lib/roofs';
import { CatSpot } from '../ui/CatSpot';
import { CityView } from '../ui/CityView';
import { Page } from '../ui/Shell';

/** A small town with a large, puzzled cat in front of it, for pages that have nothing else to show. */
export const Town = () => (
  <>
    <CityView data={sampleStreet()} answer="unsure" className="home" />
    <div className="wrap town">
      <div className="edge">
        <CatSpot mood="puzzled" answer="unsure" />
      </div>
    </div>
  </>
);

export function Missing() {
  return (
    <Page
      title={tabTitle('Nothing here')}
      weather="unsure"
      top={
        <>
          <div className="wrap ph over">
            <h1 className="big">Nothing up here but pigeons</h1>
            <p className="t">That page doesn't exist, or it moved.</p>
            <Link className="btn solid" to="/">
              Check a price
            </Link>
          </div>
          <Town />
        </>
      }
    />
  );
}
