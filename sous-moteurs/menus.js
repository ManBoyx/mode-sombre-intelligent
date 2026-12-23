// Menus : quand un sous-menu ou une fenêtre s'ouvre, on vérifie qu'il est lisible et on le pose un ton au-dessus de la page.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.menus) return;
  const ROLES = '[role="menu"],[role="listbox"],[role="dialog"],[role="tooltip"],dialog[open],details[open]>:not(summary),[aria-modal="true"],[popover]';
  let vivant = false, feuille, minuteurs = [];

  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 24 && r.bottom > 0 && r.top < innerHeight; };
  function flottant(e) {
    for (let x = e; x && x !== document.body && x !== document.documentElement; x = x.parentElement || x.getRootNode()?.host) {
      const cs = getComputedStyle(x);
      if ((cs.position === 'absolute' || cs.position === 'fixed') && (S.lire(cs.backgroundColor)?.[3] || 0) > 0.85) return x;
    }
    return null;
  }
  function verifier(x, y) {
    if (!vivant) return;
    const trouves = new Set([...document.querySelectorAll(ROLES)].slice(0, 60).filter(visible));
    for (const [dx, dy] of [[0, 28], [0, 70], [-60, 60], [60, 60]]) { const e = document.elementFromPoint(x + dx, y + dy), f = e && flottant(e); if (f) trouves.add(f); }
    const page = S.lire(S.FOND);
    for (const e of trouves) {
      if (e.hasAttribute('data-sombre-menu')) continue;
      S.secours.examiner(e, true);
      const r = e.getBoundingClientRect(), c = S.lire(getComputedStyle(e).backgroundColor);
      if (r.width > innerWidth * 0.85 && r.height > innerHeight * 0.85) continue; // une page entière n'est pas un menu
      if (c && c[3] > 0.85 && Math.abs(S.clartePercue(c) - S.clartePercue(page)) < 0.02 && S.saturation(c) < 0.03) e.setAttribute('data-sombre-menu', '');
    }
  }
  const surGeste = (e) => {
    const r = e.target?.getBoundingClientRect?.(), x = e.clientX || (r ? r.left + r.width / 2 : 0), y = e.clientY || (r ? r.bottom - 10 : 0);
    for (const m of minuteurs) clearTimeout(m);
    // Tout de suite, puis après l'animation d'ouverture.
    minuteurs = [60, 350].map((t) => setTimeout(verifier, t, x, y));
  };

  S.menus = {
    demarrer() {
      vivant = true;
      feuille = S.feuille(`[data-sombre-menu]{background-color:${S.MENU}!important;outline:1px solid rgba(255,255,255,.12);outline-offset:-1px}`);
      S.poser(feuille);
      for (const t of ['click', 'keyup', 'contextmenu']) document.addEventListener(t, surGeste, { capture: true, passive: true });
    },
    arreter() {
      if (!vivant) return;
      vivant = false;
      for (const t of ['click', 'keyup', 'contextmenu']) document.removeEventListener(t, surGeste, { capture: true });
      for (const m of minuteurs) clearTimeout(m);
      S.oter(feuille); S.nos.delete(feuille);
      for (const e of document.querySelectorAll('[data-sombre-menu]')) e.removeAttribute('data-sombre-menu');
    },
  };
})();
