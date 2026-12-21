import { useEffect, useRef, type ReactNode } from 'react';
import { AlertMark } from './BrassIcons.tsx';
import { Sheet } from './Sheet.tsx';

export function ConfirmSheet({
  open = true,
  title,
  body,
  confirmLabel,
  cancelLabel,
  icon,
  tone = 'danger',
  onConfirm,
  onCancel,
}: {
  open?: boolean | undefined;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  icon?: ReactNode | undefined;
  tone?: 'danger' | 'primary' | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const snapRef = useRef({ title, body, confirmLabel, cancelLabel, icon, tone });
  if (open) {
    snapRef.current = { title, body, confirmLabel, cancelLabel, icon, tone };
  }
  const snap = snapRef.current;

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const frame = requestAnimationFrame(() => cancelRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onCancel}
      role="alertdialog"
      className="confirm-sheet"
      header={null}
      titleId="confirm-title"
      ariaDescribedBy="confirm-body"
    >
      <div className="confirm-card">
        {snap.icon && (
          <div className="confirm-icon" aria-hidden="true">
            {typeof snap.icon === 'string' ? <AlertMark size={30} /> : snap.icon}
          </div>
        )}
        <h2 id="confirm-title">{snap.title}</h2>
        <p id="confirm-body">{snap.body}</p>
        <div className="confirm-actions">
          <button
            type="button"
            className={snap.tone === 'danger' ? 'btn danger big block' : 'btn primary big block'}
            onClick={onConfirm}
          >
            {snap.confirmLabel}
          </button>
          <button ref={cancelRef} type="button" className="btn big block" autoFocus onClick={onCancel}>
            {snap.cancelLabel}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
