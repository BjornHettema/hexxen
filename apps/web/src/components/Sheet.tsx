import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useT } from '../i18n/index.ts';
import { registerSheet, unregisterSheet } from '../store/app.ts';
import { closeTopLayer, prefersReducedMotion, supportsTopLayerExit, waitForTopLayerSettled } from '../lib/topLayer.ts';
import { CloseIcon } from './BrassIcons.tsx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string | undefined;
  titleId?: string | undefined;
  ariaLabel?: string | undefined;
  ariaDescribedBy?: string | undefined;
  role?: 'dialog' | 'alertdialog' | undefined;
  header?: ReactNode | null | undefined;
  footer?: ReactNode | undefined;
  maxHeight?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastTime: number;
  vy: number;
  dy: number;
  fromZone: boolean;
  dragging: boolean;
  captured: boolean;
}

export function Sheet({
  open,
  onClose,
  title,
  titleId,
  ariaLabel,
  ariaDescribedBy,
  role = 'dialog',
  header,
  footer,
  maxHeight,
  className,
  children,
}: SheetProps) {
  const t = useT();
  const autoId = useId();
  const sheetId = `sheet-${autoId}`;
  const resolvedTitleId = titleId ?? `${sheetId}-title`;

  const [rendered, setRendered] = useState(open);
  if (open && !rendered) {
    setRendered(true);
  }

  const dialogRef = useRef<HTMLDialogElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const cycleRef = useRef(0);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (open) {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const myCycle = ++cycleRef.current;
      dialog.removeAttribute('data-closing');
      dialog.style.transition = '';
      dialog.style.transform = '';
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          return;
        }
      }
      registerSheet(sheetId, () => onCloseRef.current());
      return () => {
        if (cycleRef.current === myCycle) {
          unregisterSheet(sheetId);
        }
      };
    }

    if (!rendered) return;
    const dialog = dialogRef.current;
    const myCycle = ++cycleRef.current;
    unregisterSheet(sheetId);
    if (!dialog) {
      setRendered(false);
      return;
    }
    if (dialog.style.transform) {
      dialog.style.transition = '';
      void dialog.offsetHeight;
      dialog.style.transform = '';
    }
    void (async () => {
      await closeTopLayer(dialog, () => cycleRef.current === myCycle);
      if (cycleRef.current !== myCycle) return;
      if (supportsTopLayerExit()) {
        await waitForTopLayerSettled(dialog);
      }
      if (cycleRef.current === myCycle && !openRef.current) {
        setRendered(false);
      }
    })();
  }, [open, rendered, sheetId]);

  useEffect(() => {
    if (!rendered) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (e.target !== dialog) return;
      if (e.cancelable) e.preventDefault();
      onCloseRef.current();
    };

    const handleNativeClose = (e: Event) => {
      if (e.target !== dialog || dialog.open) return;
      if (openRef.current) onCloseRef.current();
    };

    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target !== dialog) return;
      onCloseRef.current();
    };

    dialog.addEventListener('cancel', handleCancel);
    dialog.addEventListener('close', handleNativeClose);
    dialog.addEventListener('click', handleBackdropClick);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      dialog.removeEventListener('close', handleNativeClose);
      dialog.removeEventListener('click', handleBackdropClick);
    };
  }, [rendered]);

  if (!rendered) return null;

  const isOwnEvent = (target: EventTarget | null) =>
    (target as Element | null)?.closest?.('dialog') === dialogRef.current;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!isOwnEvent(e.target)) return;
    e.stopPropagation();
    if (prefersReducedMotion()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const target = e.target as Element | null;
    const inDragZone = Boolean(target?.closest?.('.sheet-drag-zone'));
    const scrollEl = scrollRef.current;
    const inScroll = Boolean(scrollEl && target && scrollEl.contains(target));
    if (!inDragZone && !inScroll) return;

    if (inScroll && !inDragZone) {
      if (scrollEl && scrollEl.scrollTop > 0) return;
      if (target?.closest?.('.table-editor, button, label, a, input, textarea, select, [role="button"], [role="switch"], [role="slider"]')) return;
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastTime: performance.now(),
      vy: 0,
      dy: 0,
      fromZone: inDragZone,
      dragging: false,
      captured: false,
    };
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isOwnEvent(e.target)) return;
    e.stopPropagation();
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (!d.dragging) {
      if (!d.fromZone) {
        const scrollEl = scrollRef.current;
        if (scrollEl && scrollEl.scrollTop > 0) {
          dragRef.current = null;
          return;
        }
        if (dy < -4 || (Math.abs(dx) > 10 && Math.abs(dx) >= dy)) {
          dragRef.current = null;
          return;
        }
        if (!(dy > 8 && dy > Math.abs(dx) * 1.2)) return;
      } else {
        if (dy < -6) {
          dragRef.current = null;
          return;
        }
        if (!(dy > 6 && dy > Math.abs(dx))) return;
      }
      d.dragging = true;
      if (!d.captured && drawerRef.current) {
        try {
          drawerRef.current.setPointerCapture(e.pointerId);
          d.captured = true;
        } catch {
          d.captured = false;
        }
      }
    }

    const clampedDy = Math.max(0, dy);
    const now = performance.now();
    const dt = now - d.lastTime;
    if (dt > 0) {
      d.vy = (clampedDy - d.dy) / dt;
      d.lastTime = now;
    }
    d.dy = clampedDy;

    const dialog = dialogRef.current;
    if (dialog) {
      dialog.style.transition = 'none';
      dialog.style.transform = `translateY(${clampedDy}px)`;
    }
  };

  const finishDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!isOwnEvent(e.target)) return;
    e.stopPropagation();
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    dragRef.current = null;

    if (d.captured && drawerRef.current) {
      try {
        drawerRef.current.releasePointerCapture(e.pointerId);
      } catch {
        d.captured = false;
      }
    }
    if (!d.dragging) return;

    suppressClickRef.current = true;
    requestAnimationFrame(() => {
      suppressClickRef.current = false;
    });

    const shouldDismiss = d.dy > 100 || (d.dy > 32 && d.vy > 0.45);
    if (shouldDismiss) {
      onCloseRef.current();
      return;
    }

    const dialog = dialogRef.current;
    if (dialog) {
      dialog.style.transition = '';
      dialog.style.transform = '';
    }
  };

  const hasDefaultHeader = header === undefined && Boolean(title);
  const labelledBy = ariaLabel ? undefined : (titleId ?? (hasDefaultHeader ? resolvedTitleId : undefined));
  const drawerStyle: CSSProperties | undefined = maxHeight ? { maxHeight } : undefined;

  return (
    <dialog
      ref={dialogRef}
      className={className ? `sheet-dialog ${className}` : 'sheet-dialog'}
      role={role}
      aria-labelledby={labelledBy}
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div
        ref={drawerRef}
        className="sheet-drawer"
        style={drawerStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onClickCapture={(e) => {
          if (!isOwnEvent(e.target)) return;
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
            suppressClickRef.current = false;
          }
        }}
        onClick={(e) => {
          if (!isOwnEvent(e.target)) return;
          e.stopPropagation();
        }}
      >
        <div className="sheet-drag-zone">
          <div className="sheet-handle" aria-hidden="true" />
          {header === null ? null : header !== undefined ? (
            header
          ) : title ? (
            <div className="sheet-header">
              <h1 id={resolvedTitleId}>{title}</h1>
              <button type="button" className="icon-btn" aria-label={t('common.close')} onClick={onClose}>
                <CloseIcon size={18} />
              </button>
            </div>
          ) : null}
        </div>
        <div ref={scrollRef} className="sheet-scroll">
          {children}
        </div>
        {footer !== undefined && <div className="sheet-footer">{footer}</div>}
      </div>
    </dialog>
  );
}
