import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** `lg` for long forms; the dialog scrolls when it's taller than the screen. */
  size?: 'md' | 'lg';
  /** Shows a close button (×) in the corner, with this accessible label. */
  closeLabel?: string;
}

/** Native <dialog>: focus trapping, Escape to close and the backdrop come for free. */
export function Dialog({ open, title, onClose, children, size = 'md', closeLabel }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className={`m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain ${
        size === 'lg' ? 'w-[min(36rem,calc(100vw-2rem))]' : 'w-[min(28rem,calc(100vw-2rem))]'
      } rounded-2xl border border-border bg-surface p-6 text-text backdrop:bg-black/50`}
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {closeLabel && (
          <button
            type="button"
            onClick={onClose}
            className="-mt-1 -mr-2 rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={closeLabel}
            title={closeLabel}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
    </dialog>
  );
}
