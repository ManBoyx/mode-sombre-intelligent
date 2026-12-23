// Moteur principal : lit les règles de style du site et en écrit une copie sombre, posée juste après.
// La page n'est jamais filtrée : images et vidéos ne sont pas concernées, et un menu qui s'ouvre plus tard suit déjà les règles.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.repeint) return;
  const C = S.cadence, racine = document.documentElement;
  const UTILE = /mix-blend|color|background|border|outline|shadow|fill|stroke|--/;
  const SCOPES = ['border-top', 'border-right', 'border-bottom', 'border-left', 'border-inline-start', 'border-inline-end', 'border-block-start', 'border-block-end'];
  const COTES = SCOPES.map((s) => s + '-color');

  /* ---------- Ce qu'on apprend des variables du site ---------- */
  let types, entoures, apprises;
  function type(nom, prof = 0) {
    const t = types.get(nom);
    if (!t) return undefined;
    if (t.couleur || t.image) return 'couleur';
    if (prof < 6) for (const r of t.refs) { const x = type(r, prof + 1); if (x !== 'autre') return x; }
    return 'autre';
  }
  const estImage = (nom, prof = 0) => { const t = types.get(nom); return !!t && (t.image || (prof < 6 && [...t.refs].some((r) => estImage(r, prof + 1)))); };
  const estCompose = (nom, prof = 0) => { const t = types.get(nom); return !!t && (t.compose || (prof < 6 && [...t.refs].some((r) => estCompose(r, prof + 1)))); };
  function apprendre(nom, v) {
    let t = types.get(nom);
    if (!t) { types.set(nom, t = { couleur: false, image: false, compose: false, refs: new Set() }); apprises.add(nom); }
    if (v.length > 4000) return;
    for (const m of v.matchAll(/var\(\s*(--[\w-]+)/g)) if (!t.refs.has(m[1])) { t.refs.add(m[1]); apprises.add(nom); }
    if (!t.couleur && (S.estBrut(v) || /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)a?\(/i.test(v) || (v.match(/(?<![\w#.%-])[a-z]+(?![\w(-])/gi) || []).some(S.estCouleur))) { t.couleur = true; apprises.add(nom); }
    if (!t.image && /gradient\(|\burl\(/i.test(v)) { t.image = true; apprises.add(nom); }
    if (!t.compose && t.couleur && decouper(v).length > 1 && !S.estBrut(v)) t.compose = true;
  }
  function contexte(fiche, base) {
    return {
      base,
      type(nom) { const t = type(nom); if (t === undefined) fiche.demandes.add(nom); else if (t === 'autre') fiche.demandes.add(nom); return t; },
      entoure(nom, fn) { if (entoures.get(nom) !== fn) { entoures.set(nom, fn); apprises.add('fn:' + nom); } },
    };
  }

  // Découpe « 1px solid var(--x, red) » en morceaux, sans couper les parenthèses.
  function decouper(v) {
    const r = []; let n = 0, mot = '';
    for (const c of v) { if (c === '(') n++; if (c === ')') n--; if (!n && /\s/.test(c)) { if (mot) r.push(mot); mot = ''; } else mot += c; }
    if (mot) r.push(mot);
    return r;
  }

  /* ---------- Une déclaration de style -> ses équivalents sombres : [propriété, valeur neuve, valeur d'origine, important] ---------- */
  function declarations(s, texte, ctx, fiche) {
    const d = [];
    const pose = (p, role, sous) => {
      const v = s.getPropertyValue(p);
      if (!v) return false;
      d.push([sous || p, S.convertir(v, role, ctx), v, s.getPropertyPriority(p)]);
      return true;
    };
    if (texte.includes('background')) {
      const surTexte = /\btext\b/.test(texte) && (s.getPropertyValue('background-clip') === 'text' || s.getPropertyValue('-webkit-background-clip') === 'text');
      const ombre = texte.includes('box-shadow') && !/^(none|initial|0px 0px 0px|0 0)/.test(s.getPropertyValue('box-shadow') || 'none');
      if (!pose('background-color', ombre ? 'e' : 'f')) {
        const v = s.getPropertyValue('background');
        if (v) {
          const m = decouper(v), seul = m.length === 1 && /^var\(\s*(--[\w-]+)/.exec(v), imp = s.getPropertyPriority('background');
          const neuf = S.convertir(v, surTexte ? 't' : ombre ? 'e' : 'f', ctx);
          if (seul && !estImage(seul[1])) { d.push(['background-color', neuf, v, imp]); d.push(['background-image', 'none', 'none', imp]); }
          else if (seul && !estCompose(seul[1])) d.push(['background-image', neuf, v, imp]);
          else d.push(['background', neuf, v, imp]);
        }
      } else pose('background-image', surTexte ? 't' : 'f');
    }
    if (texte.includes('border')) {
      if (!pose('border-color', 'b')) for (const c of COTES) pose(c, 'b');
      if (texte.includes('var(')) for (const p of ['border', 'border-inline', 'border-block', ...SCOPES]) {
        const v = s.getPropertyValue(p);
        if (!v || !v.includes('var(')) continue;
        const imp = s.getPropertyPriority(p);
        const teinte = decouper(v).find((m) => { const u = /^var\(\s*(--[\w-]+)/.exec(m); return u ? ctx.type(u[1]) === 'couleur' && !estCompose(u[1]) : /^(#|(rgb|hsl|ok|color|lab|lch|hwb))/i.test(m) || (/^[a-z]+$/i.test(m) && S.estCouleur(m)); });
        if (teinte) d.push([p + '-color', S.convertir(teinte, 'b', ctx), teinte, imp]);
        else if ([...v.matchAll(/var\(\s*(--[\w-]+)/g)].some((m) => estCompose(m[1]))) d.push([p, S.convertir(v, 'b', ctx), v, imp]);
      }
      if (texte.includes('border-image')) pose('border-image-source', 'b');
    }
    // « multiply » suppose un fond blanc : sur un fond sombre, l'image deviendrait noire.
    if (texte.includes('mix-blend-mode')) { const v = s.getPropertyValue('mix-blend-mode'); if (v) d.push(['mix-blend-mode', /multiply|darken|burn/.test(v) ? 'normal' : v, v, s.getPropertyPriority('mix-blend-mode')]); }
    if (texte.includes('outline')) pose('outline-color', 'b');
    if (texte.includes('shadow')) { pose('box-shadow', 'o'); pose('text-shadow', 'o'); }
    if (texte.includes('fill')) { pose('fill', 't'); pose('-webkit-text-fill-color', 't'); }
    if (texte.includes('stroke')) { pose('stroke', 't'); pose('-webkit-text-stroke-color', 't'); }
    if (texte.includes('color')) {
      pose('color', 't');
      if (texte.includes('caret-')) pose('caret-color', 't');
      if (texte.includes('decoration-color')) pose('text-decoration-color', 't');
      if (texte.includes('column-rule')) pose('column-rule-color', 'b');
      if (texte.includes('scrollbar-color')) {
        const v = s.getPropertyValue('scrollbar-color'), m = decouper(v);
        if (v) d.push(['scrollbar-color', m.length === 2 ? `${S.convertir(m[0], 'b', ctx)} ${S.convertir(m[1], 'f', ctx)}` : v, v, s.getPropertyPriority('scrollbar-color')]);
      }
      if (texte.includes('color-scheme')) { const v = s.getPropertyValue('color-scheme'); if (v) d.push(['color-scheme', 'dark', v, s.getPropertyPriority('color-scheme')]); }
    }
    if (texte.includes('--')) for (let i = 0; i < s.length; i++) {
      const p = s[i];
      if (p.charCodeAt(0) !== 45 || p.charCodeAt(1) !== 45) continue;
      const v = s.getPropertyValue(p).trim();
      apprendre(p, v);
      const t = type(p);
      if (t !== 'couleur') { fiche.demandes.add(p); for (const r of types.get(p).refs) fiche.demandes.add(r); continue; }
      const imp = s.getPropertyPriority(p);
      const brut = S.estBrut(v);
      if (brut) fiche.demandes.add('fn:' + p);
      for (const role of ['f', 't', 'b', 'o']) d.push([S.nomTeinte(p, role), brut ? S.brut(v, role, entoures.get(p)) : S.convertir(v, role, ctx), null, imp]);
    }
    return d;
  }
  // « background: var(--x); background-size: … » : le navigateur ne redonne plus la valeur d'origine.
  // Les éléments sont repris par le moteur de secours ; pour ::before et ::after, on lit le résultat sur un élément réel.
  function pseudoIllisible(selecteur, texte) {
    if (!/background-image: ;/.test(texte) || !/::?(before|after)\s*(,|$)/.test(selecteur)) return '';
    for (const morceau of selecteur.split(',')) {
      const m = /^(.*?)::?(before|after)\s*$/.exec(morceau.trim());
      let e = null;
      try { e = m && document.querySelector(m[1] || '*'); } catch {}
      if (!e) continue;
      const cs = getComputedStyle(e, '::' + m[2]);
      let r = cs.backgroundImage.includes('gradient(') ? `background-image:${S.convertir(cs.backgroundImage, 'f')};` : '';
      const c = S.couleur(cs.backgroundColor, 'f');
      if (c !== cs.backgroundColor) r += `background-color:${c};`;
      return r;
    }
    return '';
  }
  const ecrire = (d) => { let r = ''; for (const [p, v, , i] of d) r += `${p}:${v}${i ? '!important' : ''};`; return r; };

  /* ---------- Parcours des règles ---------- */
  const entete = {
    CSSMediaRule: (r) => (/^\s*print\s*$/i.test(r.media.mediaText) ? null : `@media ${r.media.mediaText}`),
    CSSSupportsRule: (r) => `@supports ${r.conditionText}`,
    CSSContainerRule: (r) => `@container ${r.conditionText}`,
    CSSLayerBlockRule: (r) => `@layer ${r.name}`,
    CSSScopeRule: (r) => `@scope ${r.start ? `(${r.start})` : ''}${r.end ? ` to (${r.end})` : ''}`,
    CSSStartingStyleRule: () => '@starting-style',
  };
  // Remplit « morceaux » avec une entrée par règle de premier niveau.
  async function lireRegles(regles, debut, ctx, fiche, morceaux) {
    for (let i = debut; i < regles.length; i++) {
      const r = regles[i];
      if (!r) break;
      fiche.lues++;
      if ((fiche.lues & 15) === 0 && C.plein()) { await C.pause(); if (fiche.morte) return; }
      const t = await ecrireRegle(r, ctx, fiche);
      if (t) morceaux.push(t);
    }
  }
  // Premier passage, très court : apprendre toutes les variables avant d'écrire, pour ne pas devoir relire les feuilles.
  async function apprendreRegles(regles, compte) {
    for (const r of regles) {
      if ((++compte.n & 63) === 0 && C.plein()) await C.pause();
      const s = r.style;
      if (s && r.constructor.name !== 'CSSFontFaceRule') for (let i = 0; i < s.length; i++) { const p = s[i]; if (p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45) apprendre(p, s.getPropertyValue(p).trim()); }
      try { const l = r.cssRules || r.styleSheet?.cssRules; if (l?.length) await apprendreRegles(l, compte); } catch {}
    }
  }
  async function ecrireRegle(r, ctx, fiche) {
    const genre = r.constructor.name;
    if (genre === 'CSSStyleRule' || genre === 'CSSNestedDeclarations') {
      const s = r.style, texte = s.length ? s.cssText : '';
      let d = texte && UTILE.test(texte) ? ecrire(declarations(s, texte, ctx, fiche)) : '';
      if (genre === 'CSSNestedDeclarations') return d;
      if (texte) d += pseudoIllisible(r.selectorText, texte);
      if (r.cssRules?.length) { const m = []; await lireRegles(r.cssRules, 0, ctx, fiche, m); d += m.join(''); }
      return d && `${r.selectorText}{${d}}`;
    }
    if (genre === 'CSSImportRule') {
      let m = [];
      try { if (r.styleSheet) await lireRegles(r.styleSheet.cssRules, 0, { ...ctx, base: r.styleSheet.href || ctx.base }, fiche, m); }
      catch { const f = await distante(r.styleSheet?.href || r.href, fiche); if (f) await lireRegles(f.cssRules, 0, { ...ctx, base: null }, fiche, m); }
      if (!m.length) return '';
      let t = m.join('\n');
      if (r.layerName != null) t = `@layer ${r.layerName}{${t}}`;
      if (r.supportsText) t = `@supports ${/^\(/.test(r.supportsText) ? r.supportsText : `(${r.supportsText})`}{${t}}`;
      return r.media?.mediaText ? `@media ${r.media.mediaText}{${t}}` : t;
    }
    if (genre === 'CSSKeyframesRule') {
      let change = false, t = '';
      for (const k of r.cssRules) {
        const s = k.style, texte = s.cssText, d = UTILE.test(texte) ? declarations(s, texte, ctx, fiche) : [];
        const faites = new Set(d.map((x) => x[0]));
        if (d.some((x) => x[1] !== x[2])) change = true;
        let reste = '';
        for (let i = 0; i < s.length; i++) if (!faites.has(s[i])) { const v = s.getPropertyValue(s[i]); if (v && !COTES.includes(s[i])) reste += `${s[i]}:${v};`; }
        t += `${k.keyText}{${k.style.animationTimingFunction ? `animation-timing-function:${k.style.animationTimingFunction};` : ''}${reste}${ecrire(d)}}`;
      }
      return change ? `@keyframes ${CSS.escape(r.name)}{${t}}` : '';
    }
    const e = entete[genre]?.(r);
    if (!e) return '';
    const m = [];
    await lireRegles(r.cssRules, 0, ctx, fiche, m);
    return m.length ? `${e}{${m.join('\n')}}` : '';
  }

  // Feuille d'un autre serveur : la page n'a pas le droit de la lire, l'arrière-plan la relit pour nous.
  const distantes = new Map();
  function distante(url, fiche) {
    if (!url || !/^https?:/.test(url)) return null;
    if (!distantes.has(url)) distantes.set(url, S.demander({ type: 'css', url }).then((r) => {
      if (!r?.texte) return null;
      const f = new CSSStyleSheet();
      try { f.replaceSync(r.texte); } catch { return null; }
      return f;
    }));
    return distantes.get(url).then((f) => { if (!f) { fiche.illisible = true; bilan.illisibles.add(url); } return f; });
  }

  /* ---------- Inventaire : quelles feuilles sont nouvelles ou ont changé ? ---------- */
  let fiches, racines, base, feuilleI, bilan, vivant = false;
  const nouvelleFiche = (feuille) => ({ feuille, n: 0, lues: 0, dernier: null, sortie: null, demandes: new Set(), vues: null, morte: false });

  async function traiter(fiche) {
    const f = fiche.feuille;
    let regles, adr = f.href || document.baseURI;
    try { regles = f.cssRules; } catch { const d = await distante(f.href, fiche); if (!d) { fiche.n = -1; return; } regles = d.cssRules; fiche.distante = true; adr = null; }
    const total = regles.length;
    if (!fiche.refaire && fiche.sortie && total > fiche.n && fiche.n > 0 && regles[fiche.n - 1] === fiche.dernier) {
      // Des règles ont été ajoutées à la fin : on ne traite que celles-là.
      const m = [], debut = fiche.n;
      fiche.n = total; fiche.dernier = regles[total - 1];
      await lireRegles(regles, debut, contexte(fiche, adr), fiche, m);
      for (const t of m) try { fiche.sortie.insertRule(t, fiche.sortie.cssRules.length); } catch {}
      return;
    }
    fiche.refaire = false;
    fiche.n = total; fiche.dernier = total ? regles[total - 1] : null;
    fiche.demandes.clear();
    const m = [];
    await lireRegles(regles, 0, contexte(fiche, adr), fiche, m);
    if (fiche.morte) return;
    let t = m.join('\n');
    const media = f.media?.mediaText;
    if (t && media && media !== 'all') t = `@media ${media}{${t}}`;
    if (!t && !fiche.sortie) return;
    fiche.sortie ??= S.feuille();
    fiche.sortie.replaceSync(t);
  }

  function aFaire(r) {
    const liste = [];
    let feuilles = [...r.styleSheets];
    for (const f of r.adoptedStyleSheets) if (!S.nos.has(f)) feuilles.push(f);
    const vues = new Map();
    for (const f of feuilles) {
      if (f.disabled || f.media?.mediaText === 'print') continue;
      let fiche = fiches.get(f);
      if (!fiche) fiches.set(f, fiche = nouvelleFiche(f));
      vues.set(f, fiche);
      if (fiche.n === -1) continue;
      let n = fiche.n, d = fiche.dernier;
      if (!fiche.distante) try { n = f.cssRules.length; d = n ? f.cssRules[n - 1] : null; } catch { if (fiche.n) continue; n = 1; }
      if (fiche.refaire || n !== fiche.n || d !== fiche.dernier) liste.push(fiche);
    }
    r.__sd = vues; // garde les feuilles en vie : sans cela, le navigateur nous en rendrait de nouvelles à chaque fois
    return liste;
  }
  function assembler(r) {
    const nos = [base];
    for (const f of r.__sd?.values() || []) if (f.sortie) nos.push(f.sortie);
    nos.push(feuilleI);
    const ici = r.adoptedStyleSheets, site = ici.filter((f) => !S.nos.has(f)), autres = ici.filter((f) => S.nos.has(f) && !nos.includes(f) && !sorties.has(f) && f !== base && f !== feuilleI);
    const voulu = [...site, ...nos, ...autres];
    for (const f of nos) sorties.add(f);
    if (voulu.length !== ici.length || voulu.some((f, i) => f !== ici[i])) r.adoptedStyleSheets = voulu;
  }
  let sorties = new WeakSet(), premier = false;

  async function inventaire() {
    if (!vivant) return;
    for (const r of racines) {
      if (r !== document && !r.host.isConnected) { racines.delete(r); continue; }
      const liste = aFaire(r);
      for (const fiche of liste) {
        if (fiche.n > 0) continue;
        let regles = null;
        try { regles = fiche.feuille.cssRules; } catch { regles = (await distante(fiche.feuille.href, fiche))?.cssRules; }
        if (regles) await apprendreRegles(regles, { n: 0 });
        if (!vivant) return;
      }
      if (r === document && !premier) { premier = true; apprises.clear(); }
      for (const fiche of liste) { await traiter(fiche); if (!vivant) return; }
    }
    // Une variable apprise tard peut changer la lecture de feuilles déjà faites.
    for (let tour = 0; apprises.size && tour < 3; tour++) {
      const neuves = apprises; apprises = new Set();
      for (const fiche of [...racines].flatMap((r) => [...(r.__sd?.values() || [])])) {
        if (fiche.n <= 0 || ![...fiche.demandes].some((d) => neuves.has(d))) continue;
        fiche.refaire = true;
        await traiter(fiche);
        if (!vivant) return;
      }
    }
    for (const r of racines) assembler(r);
  }
  let prevu = 0;
  const bientot = (ms = 60) => { if (!prevu && vivant) prevu = setTimeout(() => { prevu = 0; C.enfiler(inventaire).catch(panne); }, ms); };
  function panne(e) { bilan.panne = String(e?.message || e).slice(0, 160); }

  /* ---------- Styles écrits sur les éléments, vieux attributs HTML, icônes SVG ---------- */
  const attributsVus = new Set();
  let marques;
  const ctxI = { base: null, type: (n) => type(n), entoure(n, fn) { if (entoures.get(n) !== fn) { entoures.set(n, fn); apprises.add('fn:' + n); } } };
  const ficheI = { demandes: new Set() };
  function lireStyle(el) {
    const texte = el.getAttribute('style');
    if (!texte || !UTILE.test(texte)) { if (el.hasAttribute('data-sombre-i')) el.removeAttribute('data-sombre-i'); return; }
    let r = '';
    for (const [p, v, avant] of declarations(el.style, el.style.cssText, ctxI, ficheI)) if (v !== avant) r += `${p}:${v}!important;`;
    ficheI.demandes.clear();
    if (marques.taille > 3000) return; // couleur animée en continu : on laisse le moteur de secours corriger
    marques.marquer(el, r);
    if (apprises.size) bientot();
  }
  const VIEUX = { bgcolor: ['background-color', 'f'], text: ['color', 't'], color: ['color', 't'], bordercolor: ['border-color', 'b'] };
  function lireAttributs(el) {
    for (const a in VIEUX) {
      if ((a === 'color' && el.tagName !== 'FONT') || (a === 'text' && el.tagName !== 'BODY')) continue;
      const v = el.getAttribute(a);
      if (!v || attributsVus.has(a + v)) continue;
      attributsVus.add(a + v);
      const c = [v, '#' + v].find((x) => S.lire(x));
      if (c) try { base.insertRule(`:where([${a}="${CSS.escape(v)}"]){${VIEUX[a][0]}:${S.couleur(c, VIEUX[a][1])}}`, base.cssRules.length); } catch {}
    }
  }
  const PEINT = ['fill', 'stroke'];
  function lireSvg(svg) {
    const teintes = [];
    for (const e of [svg, ...svg.querySelectorAll('[fill],[stroke]')]) for (const a of PEINT) {
      const v = e.getAttribute(a), c = v && !/^(none|currentcolor|inherit|transparent|url)/i.test(v) && S.lire(v);
      if (c && c[3]) teintes.push([a, v, S.clartePercue(c), S.saturation(c)]);
    }
    // Un dessin qui a ses propres zones claires (logo noir sur carré blanc) est déjà lisible : on n'y touche pas.
    if (teintes.some((t) => t[2] > 0.88) && !teintes.every((t) => t[2] > 0.74)) { svg.setAttribute('data-sombre-garde', ''); return; }
    for (const [a, v, L, sat] of teintes) {
      if (L > 0.62 || (sat > 0.09 && L > 0.5) || attributsVus.has('svg' + a + v)) continue;
      attributsVus.add('svg' + a + v);
      try { base.insertRule(`:where(svg:not([data-sombre-garde]) [${a}="${CSS.escape(v)}"],svg[${a}="${CSS.escape(v)}"]:not([data-sombre-garde])){${a}:${S.couleur(v, 't')}}`, base.cssRules.length); } catch {}
    }
  }

  const enAttente = new Set(); // composants dont le contenu isolé n'est pas encore construit
  function ouvrirRacine(el) {
    const r = el.shadowRoot;
    if (!r || racines.has(r)) return !!r;
    // Une fenêtre ajoutée par une extension garde ses couleurs.
    if (r.querySelector('link[href^="chrome-extension:"],style')?.outerHTML?.includes('chrome-extension:')) return true;
    racines.add(r);
    observer.observe(r, OBSERVE);
    parcourir(r);
    bientot(0);
    return true;
  }
  function lireElement(el) {
    if (el.hasAttribute('style')) lireStyle(el);
    if (el instanceof SVGElement) { if (el.tagName === 'svg' && !el.parentElement?.closest('svg')) lireSvg(el); return; }
    if (el.hasAttribute('bgcolor') || el.tagName === 'FONT' || el.tagName === 'BODY' || el.hasAttribute('bordercolor')) lireAttributs(el);
    if (el.shadowRoot) ouvrirRacine(el); else if (el.localName.includes('-')) enAttente.add(el);
  }
  function parcourir(noeud) {
    C.enfiler(async () => {
      const w = document.createTreeWalker(noeud, NodeFilter.SHOW_ELEMENT);
      let e = noeud.nodeType === 1 ? noeud : w.nextNode(), i = 0;
      while (e && vivant) {
        lireElement(e);
        e = w.nextNode();
        if ((++i & 31) === 0 && C.plein()) await C.pause();
      }
    }).catch(panne);
  }

  const OBSERVE = { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'bgcolor', 'fill', 'stroke'] };
  const observer = new MutationObserver((ms) => {
    let feuilles = false;
    for (const m of ms) {
      if (m.type === 'attributes') { if (m.attributeName === 'style') lireStyle(m.target); else if (m.target.nodeType === 1) { const s = m.target.closest?.('svg'); if (s) lireSvg(s); else lireAttributs(m.target); } continue; }
      if (m.target.nodeName === 'STYLE') feuilles = true;
      for (const n of m.addedNodes) if (n.nodeType === 1) {
        if (n.nodeName === 'STYLE' || n.nodeName === 'LINK' || n.querySelector('style,link[rel~="stylesheet"]')) feuilles = true;
        if (n.nodeName !== 'STYLE' && n.nodeName !== 'SCRIPT' && n.nodeName !== 'LINK') { ajouts.push(n); }
      }
    }
    if (ajouts.length && !lot) lot = setTimeout(() => { lot = 0; const l = ajouts; ajouts = []; for (const n of l) if (n.isConnected) { parcourir(n); S.relais?.nouveau?.(n); } }, 30);
    // Beaucoup de sites ajoutent leurs règles en même temps que les éléments, sans autre signe visible.
    bientot(feuilles ? 0 : 120);
  });
  let ajouts = [], lot = 0, ronde = 0;
  const charge = (e) => { if (e.target?.nodeName === 'LINK') bientot(0); };

  S.repeint = {
    async demarrer(fond) {
      S.reglerFond(fond);
      vivant = true; premier = false;
      types = new Map(); entoures = new Map(); apprises = new Set(); fiches = new Map(); racines = new Set([document]); sorties = new WeakSet();
      attributsVus.clear(); enAttente.clear();
      bilan = { illisibles: new Set(), panne: null };
      base = S.feuille(`:where(html){background-color:${S.FOND};color:${S.TEXTE};color-scheme:dark;fill:${S.TEXTE};scrollbar-color:#5a5a5a transparent}:where(svg[data-sombre-garde]){fill:#000}:where(a:any-link){color:#9cc2ff}:where(iframe){border-color:#3a3a3a}`);
      marques = S.marqueur('data-sombre-i'); feuilleI = marques.feuille;
      S.poser(base);
      observer.observe(document, OBSERVE);
      document.addEventListener('load', charge, true);
      ronde = setInterval(() => {
        if (document.hidden) return;
        for (const e of enAttente) if (!e.isConnected || ouvrirRacine(e)) enAttente.delete(e);
        bientot();
      }, 1000);
      await C.enfiler(inventaire);
      if (document.body) parcourir(document.documentElement); 
      await C.file;
      if (bilan.panne) throw new Error(bilan.panne);
    },
    arreter() {
      vivant = false;
      clearInterval(ronde); clearTimeout(prevu); prevu = 0;
      observer.disconnect();
      document.removeEventListener('load', charge, true);
      for (const r of racines || []) {
        for (const f of r.__sd?.values() || []) { f.morte = true; if (f.sortie) S.nos.delete(f.sortie); }
        r.adoptedStyleSheets = r.adoptedStyleSheets.filter((f) => !sorties.has(f) && f !== base && f !== feuilleI);
        for (const e of r.querySelectorAll('[data-sombre-i],[data-sombre-garde]')) { e.removeAttribute('data-sombre-i'); e.removeAttribute('data-sombre-garde'); }
        delete r.__sd;
      }
      S.nos.delete(base); S.nos.delete(feuilleI);
      racines = null;
    },
    relire: () => bientot(0),
    get racines() { return racines; },
    get bilan() { return { feuilles: fiches?.size || 0, regles: [...(fiches?.values() || [])].reduce((t, f) => t + f.lues, 0), illisibles: bilan?.illisibles.size || 0 }; },
  };
})();
