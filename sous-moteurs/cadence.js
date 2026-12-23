// Cadence : tout le travail long passe par ici, en petites tranches, pour ne jamais bloquer la page.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.cadence) return;
  const canal = new MessageChannel(), attente = [];
  canal.port1.onmessage = () => attente.shift()?.();
  let debut = performance.now();
  const c = S.cadence = {
    tranche: 12, // ms ; ramenée à 4 dès que la page est affichée
    travail: 0,  // temps total passé, pour décider si la page est trop lourde
    plein() { return performance.now() - debut > c.tranche; },
    async pause() {
      c.travail += performance.now() - debut;
      if (document.hidden && c.tranche < 12) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
      if (c.tranche < 12) await new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(r, { timeout: 200 }) : setTimeout(r, 16)));
      else await new Promise((r) => { attente.push(r); canal.port2.postMessage(0); });
      debut = performance.now();
    },
    // Une seule tâche à la fois : les tranches ne s'additionnent pas.
    file: Promise.resolve(),
    enfiler(fn) {
      const p = c.file.then(async () => { debut = performance.now(); try { return await fn(); } finally { c.travail += performance.now() - debut; } });
      c.file = p.catch(() => {});
      return p;
    },
  };
})();
