import { flushSync } from 'react-dom';

let supportsDisplayTransition: boolean | undefined;

export function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

export function supportsTopLayerExit(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

export function supportsClosedBy(): boolean {
  return typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
}

export async function closeTopLayer(dialog: HTMLDialogElement, shouldContinue?: () => boolean): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise<void>((r) => setTimeout(r, 500)),
      ]);
    }
    if ((shouldContinue && !shouldContinue()) || !dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  if (dialog.open) dialog.close();
}

export async function waitForTopLayerSettled(dialog: HTMLDialogElement): Promise<void> {
  const animations = dialog.getAnimations({ subtree: true });
  if (animations.length === 0) return;
  await Promise.race([
    Promise.allSettled(animations.map((a) => a.finished)),
    new Promise<void>((r) => setTimeout(r, 500)),
  ]);
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export function runViewTransition(dir: 'forward' | 'backward' | 'none', update: () => void): void {
  const doc =
    typeof document !== 'undefined'
      ? (document as Document & {
          startViewTransition?: (arg: { update: () => void; types: string[] }) => unknown;
        })
      : null;
  if (
    dir === 'none' ||
    prefersReducedMotion() ||
    !doc ||
    typeof doc.startViewTransition !== 'function' ||
    typeof window === 'undefined' ||
    !window.CSS?.supports?.('selector(:active-view-transition-type(forward))')
  ) {
    update();
    return;
  }
  try {
    const vt = doc.startViewTransition({
      update: () => flushSync(update),
      types: [dir],
    }) as { ready?: Promise<void>; finished?: Promise<void> } | undefined;
    vt?.ready?.catch(() => undefined);
    vt?.finished?.catch(() => undefined);
  } catch {
    update();
  }
}
