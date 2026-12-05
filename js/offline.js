// Offline play: registers the service worker (sw.js), which caches the whole
// game, and shows a Reload banner when a new release has taken over.

export function setUpOffline(banner) {
  if (!('serviceWorker' in navigator)) return;

  // A page with no worker yet is a first visit. The first worker taking over
  // then is the start of offline play, not an update, so it gets no banner.
  const updating = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updating) banner.hidden = false;
  });

  navigator.serviceWorker.register('sw.js').then(
    (reg) => {
      // An app on the home screen can stay open in the background for days
      // without loading the page again, and the browser looks for a new
      // worker only when it does. Look on each return to the app as well.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    },
    (err) => console.warn('Service worker registration failed:', err),
  );

  // Ask the browser not to clear saved games and statistics when the device
  // runs low on space. The browser may say no, and nothing depends on it.
  navigator.storage?.persist?.().catch(() => {});
}
