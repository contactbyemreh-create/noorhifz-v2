// Mesure de fréquentation (identifiant de séance aléatoire, supprimé côté serveur après 90 jours).
(() => {
  try {
    const sid = sessionStorage.nhSid || (sessionStorage.nhSid = crypto.randomUUID());
    const send = (body) => { try { const blob = new Blob([JSON.stringify(body)], { type: 'application/json' }); if (!navigator.sendBeacon || !navigator.sendBeacon('/api/track', blob)) fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }); } catch (_) {} };
    send({ sid, event: 'start', path: location.pathname, ref: document.referrer });
    setInterval(() => { if (document.visibilityState === 'visible') send({ sid, event: 'ping' }); }, 30000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send({ sid, event: 'ping' }); });
  } catch (_) {}
})();
