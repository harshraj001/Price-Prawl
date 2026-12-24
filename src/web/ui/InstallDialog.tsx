import { useState } from 'react';
import { canInstall, install, isApple, isInstalled } from '../lib/push';
import { useSettings } from '../lib/settings';
import { Dialog } from './Dialog';
import { PushButton } from './PushButton';

/** Adds the app to the home screen, or says how to do it by hand. */
export function InstallDialog({ onClose }: { onClose: () => void }) {
  const { name } = useSettings(),
    [done, setDone] = useState(isInstalled()),
    [offered, setOffered] = useState(canInstall());
  if (done)
    return (
      <Dialog title={`${name} lives here now`} mood="happy" onClose={onClose}>
        <p className="say-it">
          Look for {name} on your home screen. In any shop's app, tap Share and pick Price-Prawl to check a product.
        </p>
        <PushButton />
      </Dialog>
    );
  return (
    <Dialog title={`Put ${name} on your phone`} onClose={onClose}>
      {offered ? (
        <>
          <p className="say-it">It opens like any other app and takes up almost no space.</p>
          <button
            type="button"
            className="btn solid full"
            onClick={() =>
              void install().then((answer) => {
                if (answer === 'yes') setDone(true);
                else setOffered(false); // the browser asks only once, so from here on it's by hand
              })
            }
          >
            Install
          </button>
        </>
      ) : isApple() ? (
        <ol className="steps">
          <li>Tap the Share button in Safari's toolbar.</li>
          <li>
            Choose <b>Add to Home Screen</b>.
          </li>
          <li>Open Price-Prawl from there and turn on notifications.</li>
        </ol>
      ) : (
        <ol className="steps">
          <li>Open your browser's menu.</li>
          <li>
            Choose <b>Install app</b> or <b>Add to Home screen</b>.
          </li>
        </ol>
      )}
    </Dialog>
  );
}
