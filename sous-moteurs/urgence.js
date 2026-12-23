// Moteur d'urgence : le négatif de la version 1, pour les pages où les deux autres moteurs ont échoué.
// La page est inversée, puis images et blocs déjà sombres sont remis à l'endroit, y compris les menus encore cachés.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.urgence) return;
  const C = S.cadence, racine = document.documentElement;
  const B = 0.95, K = 0.9;
  const FILTRE = `invert(1) hue-rotate(180deg) contrast(${K}) brightness(${B})`;
  const ENDROIT = `brightness(${(1 / B).toFixed(4)}) contrast(${(1 / K).toFixed(4)}) hue-rotate(180deg) invert(1)`;
  const TOUJOURS = new Set(['VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT', 'PICTURE']);
  const IGNORES = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'HEAD', 'TEMPLATE', 'BR', 'WBR']);
  let vivant = false, feuille;

  function aGarder(e) {
    if (TOUJOURS.has(e.tagName)) return true;
    if (e.tagName === 'IMG') {
      const src = e.currentSrc || e.src || '';
      return !(/\.svg([?#]|$)/i.test(src) || src.startsWith('data:image/svg')) || Math.max(e.clientWidth, e.clientHeight) >= 200;
    }
    // Contenu isolé et fermé : c'est presque toujours la fenêtre d'une extension.
    try { if (!e.shadowRoot && chrome.dom?.openOrClosedShadowRoot(e)) return true; } catch {}
    const cs = getComputedStyle(e), cache = cs.display === 'none' || !e.offsetParent, r = cache ? null : e.getBoundingClientRect();
    if (cs.backgroundImage.includes('url(')) return !r || (r.width >= 32 && r.height >= 32);
    const c = S.lire(cs.backgroundColor);
    // Un menu caché est jugé sur sa couleur : il sera à l'endroit dès son ouverture.
    return !!c && c[3] >= 0.85 && S.clarte(c) < 0.3 && (!r || !r.width || (r.width >= 24 && r.height >= 16));
  }
  async function passer(noeud) {
    const pile = [noeud];
    let i = 0;
    while (pile.length && vivant) {
      const e = pile.pop();
      if (e.nodeType !== 1 || IGNORES.has(e.tagName) || !e.isConnected || e.hasAttribute('data-sombre-u')) continue;
      if (e !== racine && e !== document.body && aGarder(e)) { e.setAttribute('data-sombre-u', ''); continue; }
      if (e instanceof SVGElement) continue;
      for (let c = e.lastElementChild; c; c = c.previousElementSibling) pile.push(c);
      if ((++i & 31) === 0 && C.plein()) await C.pause();
    }
  }
  const veille = new MutationObserver((ms) => {
    const l = new Set();
    for (const m of ms) if (m.type === 'attributes') l.add(m.target); else for (const n of m.addedNodes) if (n.nodeType === 1) l.add(n);
    C.enfiler(async () => {
      for (const e of l) {
        if (e === racine || e === document.body || e.parentElement?.closest('[data-sombre-u]')) continue;
        if (e.hasAttribute('data-sombre-u') && !aGarder(e)) e.removeAttribute('data-sombre-u');
        await passer(e);
      }
    });
  });

  S.urgence = {
    async demarrer() {
      vivant = true;
      const fonds = [racine, document.body].map((e) => e && getComputedStyle(e).backgroundColor).filter((c) => c && S.lire(c)?.[3] > 0.05);
      feuille = S.feuille(`html{filter:${FILTRE}!important;background-color:${fonds[0] || '#fff'}!important}[data-sombre-u]{filter:${ENDROIT}!important}`);
      S.poser(feuille);
      veille.observe(racine, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'open', 'hidden'] });
      await C.enfiler(() => passer(racine));
    },
    arreter() {
      if (!vivant) return;
      vivant = false;
      veille.disconnect();
      S.oter(feuille); S.nos.delete(feuille);
      for (const e of document.querySelectorAll('[data-sombre-u]')) e.removeAttribute('data-sombre-u');
    },
  };
})();
