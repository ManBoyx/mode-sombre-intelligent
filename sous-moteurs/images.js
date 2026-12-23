// Images : photos et vidéos ne sont jamais touchées. Seuls les logos noirs sur fond transparent sont éclaircis.
// Un texte posé sur une photo claire reprend une couleur foncée : c'est la photo qui est derrière, pas notre fond sombre.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.images) return;
  let vivant = false, feuille, faits = 0, photos = 0;
  const verdicts = new Map();

  function svgFonce(texte) {
    if (/<image\b/i.test(texte)) return false;
    let fonces = 0, clairs = 0, vus = 0;
    for (const m of texte.matchAll(/(?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z]+)/gi)) {
      if (/^(none|transparent|url|evenodd|nonzero|inherit)$/i.test(m[1])) continue;
      const c = /^currentcolor$/i.test(m[1]) ? [0, 0, 0, 1] : S.lire(m[1]);
      if (!c || !c[3]) continue;
      vus++;
      const L = S.clartePercue(c);
      if (L > 0.9) clairs++; else if (L < 0.45 && S.saturation(c) < 0.09) fonces++;
    }
    return !clairs && (vus ? fonces / vus >= 0.35 : true); // sans couleur indiquée, un SVG est noir
  }
  async function verdict(url) {
    if (!verdicts.has(url)) verdicts.set(url, S.demander({ type: 'image', url }).then(async (r) => {
      // Pas de réponse (réseau occupé, extension qui démarre) : un second essai un peu plus tard.
      if (!r || (!r.svg && r.fonce === undefined)) { await new Promise((f) => setTimeout(f, 1500)); r = await S.demander({ type: 'image', url }); }
      return r?.svg ? svgFonce(r.svg) : !!r?.fonce;
    }));
    return verdicts.get(url);
  }

  /* ---------- Texte posé sur une photo ---------- */
  const aTexte = (e) => { for (let n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.data)) return true; return false; };
  async function surPhoto(el, url) {
    const r = el.getBoundingClientRect();
    if (r.width < 160 || r.height < 90 || r.bottom < 0 || r.top > innerHeight || photos > 24) return;
    // Le bloc qui contient la photo et ses textes : on remonte tant qu'il garde à peu près la même taille.
    let bloc = el;
    for (let i = 0; i < 6 && bloc.parentElement; i++) { const q = bloc.parentElement.getBoundingClientRect(); if (q.width * q.height > r.width * r.height * 1.4) break; bloc = bloc.parentElement; }
    const textes = new Set();
    for (const e of [...bloc.querySelectorAll('*')].slice(0, 250)) {
      if (!aTexte(e)) continue;
      const q = e.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
      if (!q.width || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      let propre = false; // le texte a-t-il son propre fond, par-dessus la photo ?
      for (let z = e; z && z !== bloc && z !== el && !propre; z = z.parentElement) { const cs = getComputedStyle(z); propre = (S.lire(cs.backgroundColor)?.[3] || 0) > 0.4; }
      if (!propre) textes.add(e);
    }
    const clairs = [...textes].filter((e) => { const c = S.lire(getComputedStyle(e).color); return c && c[3] > 0.4 && S.clartePercue(c) > 0.62; });
    if (!clairs.length) return;
    photos++;
    const g = (await S.demander({ type: 'zones', url }))?.zones;
    if (!g || !vivant) return;
    for (const e of clairs) {
      const t = e.getBoundingClientRect(), q = (v, a, n) => Math.min(7, Math.max(0, Math.floor(((v - a) / n) * 8)));
      let s = 0, n = 0;
      for (let y = q(t.top, r.top, r.height); y <= q(t.bottom - 1, r.top, r.height); y++) for (let x = q(t.left, r.left, r.width); x <= q(t.right - 1, r.left, r.width); x++) { s += g[y * 8 + x]; n++; }
      if (n && s / n > 0.68) e.setAttribute('data-sombre-photo', '');
    }
  }
  function photo(e) {
    if (e.nodeName === 'IMG') { const u = e.currentSrc || e.src; if (u) surPhoto(e, u); return; }
    const m = /url\("([^"]+)"\)/.exec(getComputedStyle(e).backgroundImage);
    if (m) surPhoto(e, m[1]);
  }
  async function juger(img, essai = 0) {
    // L'image ou son fond ne sont pas toujours prêts tout de suite : on repasse jusqu'à trois fois.
    const plusTard = () => { if (essai < 3) setTimeout(() => vivant && img.isConnected && juger(img, essai + 1), 700 * (essai + 1)); };
    const r = img.getBoundingClientRect();
    if (!r.width) return plusTard();
    if (r.width > 460 || r.height > 170 || faits > 60) return;
    const cs = getComputedStyle(img), url = img.currentSrc || img.src, f = S.lire(cs.backgroundColor);
    if (!url || cs.filter !== 'none' || (f && f[3] > 0.3)) return;
    const d = S.fondDe(img.parentElement || img);
    if (d.image) return;
    if (!d.c || S.clartePercue(d.c) > 0.5) return plusTard();
    faits++;
    if (await verdict(url) && vivant && (img.currentSrc || img.src) === url) img.setAttribute('data-sombre-logo', '');
  }
  // Une image n'est analysée que lorsqu'elle devient visible.
  const vue = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { vue.unobserve(e.target); const i = e.target, fait = () => { if (vivant) { if (i.nodeName === 'IMG') juger(i); setTimeout(() => vivant && photo(i), 250); } }; if (i.nodeName !== 'IMG' || i.complete) fait(); else i.addEventListener('load', fait, { once: true }); } });

  S.images = {
    demarrer() {
      vivant = true; faits = photos = 0;
      feuille = S.feuille('[data-sombre-logo]{filter:invert(1) hue-rotate(180deg)!important}[data-sombre-photo]:not(#\\_#\\_#\\_){color:#111!important}');
      S.poser(feuille);
      S.images.examiner(document);
    },
    examiner(n) { if (!vivant) return; if (n.nodeName === 'IMG') vue.observe(n); else for (const i of n.querySelectorAll?.('img,[style*="url("]') || []) vue.observe(i); },
    arreter() {
      if (!vivant) return;
      vivant = false; vue.disconnect(); S.oter(feuille); S.nos.delete(feuille);
      for (const a of ['data-sombre-logo', 'data-sombre-photo']) for (const e of document.querySelectorAll(`[${a}]`)) e.removeAttribute(a);
    },
  };
})();
