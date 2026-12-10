/** Мост для Playwright: только dev/test, в production не устанавливается (HR-013). */
export function installTestBridge(): void {
  if (!import.meta.env.DEV) return;
  window.__HEXREALMS__ = {
    getLocation: () => window.location.pathname,
  };
}
