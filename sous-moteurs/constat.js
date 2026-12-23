// Constat : la page est-elle déjà sombre ? On croise ce que le site annonce et ce qu'on mesure à l'écran.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  const racine = document.documentElement;
  const toile = document.createElement('canvas');
  toile.width = toile.height = 1;
  const cx = toile.getContext('2d', { willReadFrequently: true });
  const memo = new Map();

  // N'importe quelle couleur CSS -> [r, v, b, alpha], ou null si ce n'en est pas une.
  S.lire = (texte) => {
    let v = memo.get(texte);
    if (v !== undefined) return v;
    v = null;
    let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+)(%?)\s*)?\)$/i.exec(texte);
    if (m) v = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : m[5] ? m[4] / 100 : +m[4]];
    else if ((m = /^#([0-9a-f]{3,8})$/i.exec(texte))) {
      let h = m[1];
      if (h.length < 5) h = [...h].map((c) => c + c).join('');
      if (h.length === 6 || h.length === 8) v = [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255)), v[3] /= 255;
    } else {
      cx.fillStyle = '#010203'; cx.fillStyle = texte;
      const un = cx.fillStyle;
      cx.fillStyle = '#030201'; cx.fillStyle = texte;
      if (un === cx.fillStyle) {
        cx.clearRect(0, 0, 1, 1); cx.fillRect(0, 0, 1, 1);
        const d = cx.getImageData(0, 0, 1, 1).data;
        v = [d[0], d[1], d[2], d[3] / 255];
      }
    }
    if (memo.size > 6000) memo.clear();
    memo.set(texte, v);
    return v;
  };
  const clarte = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  S.clarte = clarte;

  const NEUTRES = new Set(['IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'EMBED', 'OBJECT', 'PICTURE', 'svg']);
  const MOT_SOMBRE = /(^|[^a-z])(dark|darkmode|night|nuit|sombre)([^a-z]|$)/i, MOT_CLAIR = /(^|[^a-z])(light|day|clair)([^a-z]|$)/i;

  function annonce() {
    const cs = getComputedStyle(racine).colorScheme || '';
    const meta = document.querySelector('meta[name="color-scheme"]')?.content || '';
    for (const t of [cs, meta]) if (/dark/.test(t) && (!/light/.test(t) || matchMedia('(prefers-color-scheme: dark)').matches)) return 'sombre';
    const mots = [racine, document.body].map((e) => e && ['class', 'data-theme', 'data-bs-theme', 'data-color-mode', 'data-color-scheme', 'data-mode', 'theme'].map((a) => e.getAttribute(a) || '').join(' ')).join(' ');
    // « theme-dark light-header » : deux mots contraires ne prouvent rien.
    return MOT_SOMBRE.test(mots) && !MOT_CLAIR.test(mots) ? 'sombre' : null;
  }

  // Renvoie { etat: 'sombre' | 'clair' | 'transparent', part } ; part = proportion d'écran sombre.
  S.mesurer = () => {
    const w = innerWidth, h = innerHeight;
    const dit = annonce();
    const base = [document.body, racine].map((e) => e && S.lire(getComputedStyle(e).backgroundColor)).find((c) => c && c[3] >= 0.9);
    const vide = /dark/.test(getComputedStyle(racine).colorScheme) && dit === 'sombre' ? 0.05 : 1;
    let sombres = 0, valides = 0, opaques = 0;
    const textes = [];
    if (w && h) for (const fy of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      let l = base ? clarte(base) : vide, saute = false, texteLu = false, trouve = !!base;
      for (const el of document.elementsFromPoint(w * fx, h * fy)) {
        if (NEUTRES.has(el.tagName)) { saute = true; break; } // photo, vidéo : ne dit rien du thème
        const cs = getComputedStyle(el);
        if (!texteLu && el !== racine) { const t = S.lire(cs.color); if (t) textes.push(clarte(t)); texteLu = true; }
        const lu = S.lire(cs.backgroundColor), c = lu && [lu[0], lu[1], lu[2], lu[3] * cs.opacity];
        if (c && c[3] >= 0.9) { l = clarte(c); trouve = true; break; }
        // Voile derrière une fenêtre de cookies : à moitié transparent, il ne dit pas si le site est sombre.
        if (c && c[3] >= 0.25 && clarte(c) < 0.35 && !base) { saute = true; break; }
        if (cs.backgroundImage !== 'none' && el !== racine) { saute = true; break; }
      }
      if (saute) continue;
      valides++;
      if (trouve) opaques++;
      sombres += l < 0.35 ? 1 : l < 0.6 ? 0.5 : 0;
    }
    const part = valides ? sombres / valides : 0;
    if (!base && !opaques && window !== window.top) return { etat: 'transparent', part };
    if (valides >= 8) {
      if (part >= 0.6) return { etat: 'sombre', part };
      if (part <= 0.35) return { etat: 'clair', part };
      return { etat: dit === 'sombre' || (base && clarte(base) < 0.25) ? 'sombre' : 'clair', part };
    }
    // Écran couvert d'images : on se fie au fond du corps, puis à la couleur du texte.
    if (base) return { etat: clarte(base) < 0.3 ? 'sombre' : 'clair', part };
    if (dit) return { etat: dit, part };
    textes.sort((a, b) => a - b);
    return { etat: textes.length >= 5 && textes[textes.length >> 1] > 0.6 ? 'sombre' : 'clair', part };
  };
})();
