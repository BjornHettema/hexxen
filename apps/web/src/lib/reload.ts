export function reloadApp(): void {
  const doReload = () => window.location.reload();
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    doReload();
    return;
  }
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 800));
  const check = navigator.serviceWorker
    .getRegistration()
    .then((reg) => reg?.update())
    .then(() => undefined)
    .catch(() => undefined);
  void Promise.race([check, timeout]).finally(doReload);
}
