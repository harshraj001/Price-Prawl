import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { meQuery, problemOf } from '../lib/api';
import { pushState, type PushState, tryIt, turnOff, turnOn } from '../lib/push';
import { useSettings } from '../lib/settings';
import { play } from '../lib/speaker';
import { show } from './Dialog';
import { toast } from './toast';

/** Turns notifications on, and explains what to do when this browser won't allow it. */
export function PushButton() {
  const { name } = useSettings(),
    { data: me } = useQuery(meQuery),
    cache = useQueryClient(),
    [state, setState] = useState<PushState | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  if (!me || !state)
    return (
      <p className="hint" aria-hidden="true">
        &nbsp;
      </p>
    );
  const run = async (job: () => Promise<PushState>) => {
    setBusy(true);
    try {
      const next = await job();
      setState(next);
      await cache.invalidateQueries({ queryKey: ['me'] });
      if (next === 'on') {
        play('notified');
        toast('Notifications are on');
      }
    } catch (error) {
      play('sorry');
      toast(problemOf(error).error);
    }
    setBusy(false);
  };

  // The list may have been deleted from another device, and then nobody would send anything here
  if (state === 'on' && me.push)
    return (
      <div className="row">
        <p className="hint">{name} can notify you on this device.</p>
        <button
          type="button"
          className="txt"
          onClick={() =>
            void tryIt().then(
              (sent) =>
                toast(
                  sent
                    ? 'Sent. It should appear in a moment.'
                    : "That didn't go through. Turn notifications off and on again.",
                ),
              (error: unknown) => toast(problemOf(error).error),
            )
          }
        >
          Send a test
        </button>
        <button
          type="button"
          className="txt"
          onClick={() =>
            void run(async () => {
              await turnOff();
              return 'off';
            })
          }
        >
          Turn off
        </button>
      </div>
    );
  if (state === 'blocked')
    return (
      <p className="hint">
        Notifications are blocked for this site. You can allow them in your browser's site settings. Until then, drops
        show up in your list.
      </p>
    );
  if (state === 'needs-install')
    return (
      <div>
        <button type="button" className="btn solid" onClick={() => show('install')}>
          Put {name} on my phone
        </button>
        <p className="hint">iPhones only allow notifications after that. Drops always show up in your list too.</p>
      </div>
    );
  if (state === 'none')
    return (
      <p className="hint">This browser can't show notifications. Drops show up in your list, so check back here.</p>
    );
  return (
    <button type="button" className="btn solid" disabled={busy} onClick={() => void run(() => turnOn(me))}>
      {busy ? 'One moment' : 'Notify me on this device'}
    </button>
  );
}
