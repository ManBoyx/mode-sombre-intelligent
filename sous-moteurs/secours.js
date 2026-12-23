// Moteur de secours : regarde les éléments affichés, un par un, et corrige ceux qui sont restés clairs ou illisibles.
//  - en appoint du moteur principal, il ne corrige que ce qui lui a échappé ;
//  - en complet, il fait tout le travail quand les règles du site sont inutilisables.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.secours) return;
  const C = S.cadence, racine = document.documentElement;
  const IGNORES = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'HEAD', 'TITLE', 'TEMPLATE', 'BR', 'WBR', 'IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT', 'PICTURE', 'SOURCE', 'AUDIO', 'TRACK', 'PARAM']);
  const CHAMPS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);
  let vivant = false, complet = false, marques, base, memo, corriges = 0;

  const parentDe = (e) => e.parentElement || e.getRootNode()?.host || null;
  // Fond réellement visible derrière un élément : on remonte jusqu'au premier fond opaque.
  function fond(e) {
    const chemin = [];
    let r = null;
    for (let x = e; x; x = parentDe(x)) {
      const m = memo.get(x);
      if (m) { r = m; break; }
      chemin.push(x);
      const cs = getComputedStyle(x), c = S.lire(cs.backgroundColor);
      if (c && c[3] >= 0.6) { r = { c, image: cs.backgroundImage.includes('url(') }; break; }
      if (cs.backgroundImage !== 'none') { r = { c: null, image: true }; break; }
    }
    r ??= { c: S.lire(S.FOND), image: false };
    for (const x of chemin) memo.set(x, r);
    return r;
  }
  S.fondDe = (e) => { memo = new Map(); return fond(e); };
  const aDuTexte = (e) => { for (let n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.data)) return true; return CHAMPS.has(e.tagName); };

  function regle(e) {
    const cs = getComputedStyle(e);
    let r = '', c = S.lire(cs.backgroundColor), img = cs.backgroundImage;
    if (c && c[3] >= 0.5 && S.clartePercue(c) > 0.62) {
      const n = S.couleur(cs.backgroundColor, 'f');
      r += `background-color:${n}!important;`;
      c = S.lire(n);
    }
    if (img.includes('gradient(') && !img.includes('url(') && cs.webkitBackgroundClip !== 'text') {
      const t = (img.match(/rgba?\([^)]*\)/g) || []).map(S.lire).filter((x) => x && x[3] > 0.5);
      if (t.length && t.reduce((s, x) => s + S.clartePercue(x), 0) / t.length > 0.62) { img = S.convertir(img, 'f'); r += `background-image:${img}!important;`; }
    }
    if (c && c[3] >= 0.6) memo.set(e, { c, image: img.includes('url(') });
    if (complet && cs.borderTopStyle !== 'none' && cs.borderTopWidth !== '0px') {
      const b = S.lire(cs.borderTopColor);
      if (b && b[3] > 0.3 && S.clartePercue(b) > 0.7) r += `border-color:${S.couleur(cs.borderTopColor, 'b')}!important;`;
    }
    if (aDuTexte(e)) {
      const t = S.lire(cs.color), f = fond(e);
      if (t && t[3] > 0.3 && f.c && !f.image && cs.webkitBackgroundClip !== 'text' && S.contraste(t, f.c) < 2.4) {
        let n = S.couleur(cs.color, 't');
        if (S.contraste(S.lire(n), f.c) < 3) n = S.clartePercue(f.c) < 0.6 ? S.TEXTE : 'rgb(17,17,17)';
        r += `color:${n}!important;`;
      }
    }
    return r;
  }

  // On lit tout un lot, puis on écrit : alterner les deux obligerait le navigateur à recalculer la page à chaque élément.
  function traiter(lot, forcer) {
    memo = new Map();
    if (forcer) for (const e of lot) if (e.hasAttribute('data-sombre-s')) e.removeAttribute('data-sombre-s');
    const poses = [];
    for (const e of lot) if (e.isConnected && !e.hasAttribute('data-sombre-s')) { const r = regle(e); if (r) poses.push([e, r]); }
    for (const [e, r] of poses) { marques.marquer(e, r); suivre(e); }
    corriges += poses.length;
  }
  async function passer(noeud, forcer, limite = 12000) {
    let lot = [], vus = 0;
    const pile = [noeud];
    while (pile.length && vivant && vus < limite) {
      const e = pile.pop();
      if (e.nodeType === 1) {
        if (IGNORES.has(e.tagName) || e instanceof SVGElement || e.hasAttribute('data-sombre-garde')) continue;
        lot.push(e); vus++;
      }
      if (e.shadowRoot && S.repeint?.racines?.has(e.shadowRoot)) pile.push(e.shadowRoot);
      for (let c = e.lastElementChild; c; c = c.previousElementSibling) pile.push(c);
      if (lot.length >= 100) { traiter(lot, forcer); lot = []; if (C.plein()) await C.pause(); }
    }
    if (lot.length && vivant) traiter(lot, forcer);
  }

  let changes = new Set(), minuteur = 0;
  const veille = new MutationObserver((ms) => {
    for (const m of ms) changes.add(m.target);
    if (!minuteur) minuteur = setTimeout(() => {
      minuteur = 0;
      const l = [...changes]; changes = new Set();
      C.enfiler(async () => { for (const e of l) if (e.isConnected && vivant) await passer(e, true, complet ? 400 : 40); });
    }, 120);
  });
  const suivre = (e) => { if (!complet) veille.observe(e, { attributes: true, attributeFilter: ['class', 'style'] }); };

  S.secours = {
    async demarrer({ complet: tout }) {
      vivant = true; complet = tout; corriges = 0; memo = new Map();
      marques = S.marqueur('data-sombre-s');
      if (complet) {
        base = S.feuille(`html{color-scheme:dark!important}:where(html){background-color:${S.FOND};color:${S.TEXTE};fill:${S.TEXTE}}`);
        S.poser(base);
        veille.observe(document, { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
      }
      S.poser(marques.feuille);
      await C.enfiler(() => passer(racine, false));
    },
    examiner(noeud, forcer = false) { if (vivant) return C.enfiler(() => passer(noeud, forcer, 3000)); },
    arreter() {
      if (!vivant) return;
      vivant = false;
      veille.disconnect(); clearTimeout(minuteur); minuteur = 0; changes.clear();
      for (const f of [base, marques?.feuille]) if (f) { S.oter(f); S.nos.delete(f); }
      base = null;
      for (const e of document.querySelectorAll('[data-sombre-s]')) e.removeAttribute('data-sombre-s');
    },
    get corriges() { return corriges; },
  };
})();
