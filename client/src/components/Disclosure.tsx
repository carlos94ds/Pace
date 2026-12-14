import { ChevronDown } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

interface DisclosureProps {
  /** Shown in the header button; the whole header opens and closes the content. */
  title: ReactNode;
  /** A short line under the title, visible while closed (e.g. "2 trainings"). */
  summary?: ReactNode;
  defaultOpen?: boolean;
  /** Keeps it open regardless of the user, e.g. while a field inside has an error. */
  forceOpen?: boolean;
  children: ReactNode;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
}

/**
 * A header that folds its content in and out. Closed by default. The content stays mounted
 * while closed, so typed values, pending taps and form fields are kept.
 */
export function Disclosure({
  title,
  summary,
  defaultOpen = false,
  forceOpen = false,
  children,
  className = '',
  headerClassName = 'rounded-xl px-4 py-3',
  bodyClassName = 'px-4 pb-4',
}: DisclosureProps) {
  const [userOpen, setUserOpen] = useState(defaultOpen);
  const open = userOpen || forceOpen;
  const id = useId();

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setUserOpen(!open)}
        className={`flex w-full items-center gap-3 text-left hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-accent ${headerClassName}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {summary && <span className="mt-0.5 block text-sm text-muted">{summary}</span>}
        </span>
        <ChevronDown
          className={`size-4 shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {/* `hidden` sits on a plain wrapper so a flex or grid body class can't override it. */}
      <div id={id} hidden={!open}>
        <div className={bodyClassName}>{children}</div>
      </div>
    </div>
  );
}

/** A card whose title folds the card's content in and out. */
export function CollapsibleCard({
  title,
  description,
  defaultOpen,
  forceOpen,
  children,
}: {
  title: string;
  description?: string;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface">
      <Disclosure
        title={<span className="text-base font-semibold">{title}</span>}
        summary={description}
        defaultOpen={defaultOpen}
        forceOpen={forceOpen}
        headerClassName="rounded-2xl px-5 py-4 sm:px-6"
        bodyClassName="px-5 pb-5 sm:px-6 sm:pb-6"
      >
        {children}
      </Disclosure>
    </section>
  );
}
