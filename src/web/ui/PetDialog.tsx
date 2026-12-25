import { useState } from 'react';
import { burst, buzz, middle } from '../lib/joy';
import { change, useCalm, useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { COATS } from '../scene/cat/coats';
import { catPicture } from './CatSpot';
import { Dialog } from './Dialog';

/** Choose a coat, a name and how lively everything is. */
export function PetDialog({ onClose }: { onClose: () => void }) {
  const now = useSettings(),
    calm = useCalm(),
    [name, setName] = useState(now.name);
  const finish = () => {
    change({ name: name.trim() || 'Prawl' });
    onClose();
  };
  return (
    <Dialog title="Make the cat yours" onClose={finish}>
      <div className="coats" role="group" aria-label="Coat">
        {COATS.map((coat) => (
          <button
            key={coat.id}
            type="button"
            aria-pressed={coat.id === now.coat}
            onClick={() => {
              change({ coat: coat.id });
              buzz(8);
              play('coat');
              const cat = document.querySelector('dialog .cat');
              if (cat) burst(middle(cat), ['heart'], 7, 0.7);
            }}
          >
            <span className="face">
              <img src={catPicture(coat.id, 'face')} alt="" width="96" height="96" loading="lazy" />
              {coat.id === now.coat && (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6.5 12.5 3.800 3.800 7.400-8" />
                </svg>
              )}
            </span>
            {coat.label}
          </button>
        ))}
      </div>
      <label className="field-label" htmlFor="cat-name">
        Name
      </label>
      <input
        id="cat-name"
        className="in2"
        maxLength={14}
        value={name}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.closest('dialog')?.close();
        }}
      />
      <div className="choices">
        <div>
          <p className="field-label" id="mv">
            Movement
          </p>
          <div className="seg" role="group" aria-labelledby="mv">
            <button type="button" aria-pressed={!calm} onClick={() => change({ movement: 'lively' })}>
              Lively
            </button>
            <button type="button" aria-pressed={calm} onClick={() => change({ movement: 'calm' })}>
              Calm
            </button>
          </div>
        </div>
        <div>
          <p className="field-label" id="sn">
            Sounds
          </p>
          <div className="seg" role="group" aria-labelledby="sn">
            <button type="button" aria-pressed={!now.sound} onClick={() => change({ sound: false })}>
              Off
            </button>
            <button
              type="button"
              aria-pressed={now.sound}
              onClick={() => {
                change({ sound: true });
                play('chirp');
              }}
            >
              On
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="btn solid full stay"
        onClick={(event) => event.currentTarget.closest('dialog')?.close()}
      >
        Done
      </button>
    </Dialog>
  );
}
