import { type ReactNode, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import { play } from '../lib/speaker';
import type { Mood } from '../scene/cat/moods';
import { CatSpot } from './CatSpot';
import { useNote } from './toast';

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
    note = useNote(),
    close = useRef(onClose),
    pressed = useRef<EventTarget | null>(null),
    said = useRef(title);
  close.current = onClose;
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    play('open');
    dialog.querySelector('h2')?.focus(); // or the cat would take it, being first
    // The browser announces a close a moment late, by which time the dialog may be open again
    const done = () => {
      if (dialog.open) return;
      play('close');
      close.current();
    };
    dialog.addEventListener('close', done);
    return () => {
      dialog.removeEventListener('close', done);
      dialog.close();
    };
  }, []);
  useEffect(() => {
    // The button that brought us here is gone by now, and a new title is worth hearing
    if (said.current !== title) box.current?.querySelector('h2')?.focus();
    said.current = title;
  }, [title]);
  return (
    <dialog
      ref={box}
      aria-labelledby={id}
      onPointerDown={(event) => {
        pressed.current = event.target;
      }}
      onClick={(event) => {
        // Only a press that also began outside. Selecting text and letting go out there isn't a goodbye
        if (event.target === box.current && pressed.current === box.current) box.current.close();
      }}
    >
      {/* Everything outside an open dialog is silent, so messages are repeated in here for screen readers */}
      <p className="sr" role="status">
        {note?.text}
      </p>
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
