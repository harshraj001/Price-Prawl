import { useEffect, useRef, useSyncExternalStore } from 'react';
import { play } from '../lib/speaker';

interface Note {
  text: string;
  action?: { label: string; run: () => void };
  id: number;
}
let note: Note | null = null,
  timer = 0,
  count = 0;
const listeners = new Set<() => void>();
const set = (next: Note | null) => {
  note = next;
  for (const listener of listeners) listener();
};

export function toast(text: string, action?: Note['action']): void {
  set({ text, id: ++count, ...(action && { action }) });
  leaveSoon();
}
const stay = (): void => clearTimeout(timer);
/** Something to press takes longer to reach than something to read. */
function leaveSoon(): void {
  stay();
  timer = window.setTimeout(() => set(null), note?.action ? 20_000 : 4500);
}
const UNDO_KEY = /Mac|iP(hone|ad)/.test(globalThis.navigator?.platform ?? '') ? '⌘ Z' : 'Ctrl Z';
/** The message on screen, if there is one. */
export const useNote = (): Note | null =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => note,
    () => note,
  );
export function Toaster() {
  const now = useNote();
  const box = useRef<HTMLDivElement>(null),
    from = useRef<HTMLElement | null>(null);
  const act = () => {
    const held = box.current?.contains(document.activeElement);
    now?.action?.run();
    play('undo'); // the only thing a message ever offers
    set(null);
    // The button is about to go, and the keyboard shouldn't go with it
    if (held) (from.current?.isConnected ? from.current : document.getElementById('main'))?.focus();
  };
  useEffect(() => {
    // Shown again for every message, so it ends up above any dialog that opened in between
    if (now && box.current?.showPopover) {
      if (box.current.matches(':popover-open')) box.current.hidePopover();
      box.current.showPopover();
    }
  }, [now]);
  useEffect(() => {
    // The message is the last thing on the page, many Tabs away. The keys everyone knows for this work from anywhere
    if (!now?.action) return;
    const press = (event: KeyboardEvent) => {
      const typing = (event.target as Element).closest?.('input, textarea, select, [contenteditable]');
      if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || typing) return;
      event.preventDefault();
      act();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  });
  return (
    <div
      id="toast"
      role="status"
      popover="manual"
      ref={box}
      className={now ? 'on' : ''}
      onPointerEnter={stay}
      onPointerLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) leaveSoon();
      }}
      onFocus={(event) => {
        stay();
        from.current = event.relatedTarget as HTMLElement | null;
      }}
      onBlur={leaveSoon}
    >
      <span key={now?.id}>
        {now?.text}
        {now?.action && <span className="sr keyed">. Press {UNDO_KEY} to undo</span>}
      </span>
      {now?.action && (
        <button type="button" className="txt" onClick={act}>
          {now.action.label}
          <kbd className="keyed" aria-hidden="true">
            {UNDO_KEY}
          </kbd>
        </button>
      )}
    </div>
  );
}
