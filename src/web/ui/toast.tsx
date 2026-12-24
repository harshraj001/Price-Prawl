import { useEffect, useRef, useSyncExternalStore } from 'react';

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
  clearTimeout(timer);
  set({ text, id: ++count, ...(action && { action }) });
  timer = window.setTimeout(() => set(null), action ? 7000 : 4500);
}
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
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Shown again for every message, so it ends up above any dialog that opened in between
    if (now && box.current?.showPopover) {
      if (box.current.matches(':popover-open')) box.current.hidePopover();
      box.current.showPopover();
    }
  }, [now]);
  return (
    <div id="toast" role="status" popover="manual" ref={box} className={now ? 'on' : ''}>
      <span key={now?.id}>{now?.text}</span>
      {now?.action && (
        <button
          type="button"
          className="txt"
          onClick={() => {
            now.action!.run();
            set(null);
          }}
        >
          {now.action.label}
        </button>
      )}
    </div>
  );
}
