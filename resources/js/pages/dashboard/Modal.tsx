import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';
export function useDialogFocus(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
    return () => {
      dialog.close();
      requestAnimationFrame(() => {
        if (document.querySelector('dialog[open]')) return;
        const focused = document.activeElement;
        if (focused && focused !== document.body) return;
        if (
          trigger instanceof HTMLElement &&
          trigger.isConnected &&
          trigger.getClientRects().length
        ) {
          trigger.focus({ preventScroll: true });
        } else {
          Array.from(
            document.querySelectorAll<HTMLElement>(
              '.sd-topbar [data-focus-return]',
            ),
          )
            .find((control) => control.getClientRects().length)
            ?.focus({ preventScroll: true });
        }
      });
    };
  }, [ref]);
}
export function Modal({
  title,
  heading,
  close,
  children,
  className,
  variant = 'dialog',
}: {
  title: string;
  heading?: ReactNode;
  close: () => void;
  children: ReactNode;
  className?: string;
  variant?: 'dialog' | 'drawer' | 'menu';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useDialogFocus(ref);
  return (
    <dialog
      className={className}
      data-variant={variant}
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sd-modal">
        <div className="sd-line">
          {heading ?? <h2>{title}</h2>}
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
