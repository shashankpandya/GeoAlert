// Registers the offline service worker (see /sw.js). Safe to run after the load event.
(function () {
  if (!('serviceWorker' in navigator)) return;
  function reg() { navigator.serviceWorker.register('/sw.js').catch(function (e) { console.warn('[GeoAlert] offline mode unavailable:', e); }); }
  if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
})();
