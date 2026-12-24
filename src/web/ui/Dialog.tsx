import { type ReactNode, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import type { Mood } from '../scene/cat/Cat';
import { CatSpot } from './CatSpot';

/** A dialog with the cat sitting on its top edge. */
export function Dialog({
  title,
  mood = 'listen',
  onClose,
  children,
}: {
  title: ReactNode;
  mood?: Mood;
  onClose: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDialogElement>(null),
    id = useId(),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    dialog.querySelector('h2')?.focus(); // or the cat would take it, being first
    // The browser announces a close a moment late, by which time the dialog may be open again
    const done = () => {
      if (!dialog.open) close.current();
    };
    dialog.addEventListener('close', done);
    return () => {
      dialog.removeEventListener('close', done);
      dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={box}
      aria-labelledby={id}
      onClick={(event) => {
        if (event.target === box.current) box.current.close();
      }}
    >
      <div className="perch">
        <CatSpot mood={mood} />
        <div className="dlg">
          <button type="button" className="shut" aria-label="Close" onClick={() => box.current?.close()}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.400"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          <h2 id={id} tabIndex={-1}>
            {title}
          </h2>
          {children}
        </div>
      </div>
    </dialog>
  );
}

/* Dialogs any page can open */
export type Open = 'pet' | 'install' | 'keep' | null;
let open: Open = null;
const listeners = new Set<() => void>();
export const show = (next: Open): void => {
  open = next;
  for (const listener of listeners) listener();
};
export const useOpen = (): Open =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => open,
    () => open,
  );
