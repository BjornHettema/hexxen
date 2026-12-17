import { useEffect, useRef, type ReactNode } from 'react';
import { AlertMark } from './BrassIcons.tsx';

export function ConfirmSheet({
  title,
  body,
  confirmLabel,
  cancelLabel,
  icon,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  icon?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className="confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body">
      <div className="confirm-card">
        <div className="sheet-handle" aria-hidden="true" />
        {icon && (
          <div className="confirm-icon" aria-hidden="true">
            {typeof icon === 'string' ? <AlertMark size={30} /> : icon}
          </div>
        )}
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-body">{body}</p>
        <div className="confirm-actions">
          <button type="button" className="btn danger big block" onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button ref={cancelRef} type="button" className="btn big block" onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
