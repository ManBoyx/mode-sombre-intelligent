// Couleurs : l'équivalent sombre d'une couleur, selon son rôle. La teinte reste, seule la clarté change.
// Rôles : f fond, e fond surélevé (menu, carte), g dégradé, t texte, b bordure, o ombre.
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.couleur) return;
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

  // OKLab : un écart de clarté y correspond à ce que l'œil perçoit.
  function versLab([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function versRvb(L, a, b) {
    for (let i = 0; i < 24; i++) {
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      // Hors de l'écran : on désature peu à peu plutôt que de fausser la teinte.
      if (i === 23 || c.every((x) => x >= -0.0005 && x <= 1.0005)) return c.map((x) => Math.round(255 * gam(Math.min(1, Math.max(0, x)))));
      a *= 0.9; b *= 0.9;
    }
  }
  const BASES = { noir: [0, 0.13], sombre: [0.19, 0.19], anthracite: [0.265, 0.265] };
  let base = BASES.sombre;

  const versFond = (L, C, haut) => {
    if (L < 0.4) return L; // déjà sombre
    const plancher = L > 0.985 && !haut ? base[0] : base[1] + (haut ? 0.045 : 0);
    return Math.min(0.52, plancher + (0.4 - base[1]) * ((1 - L) / 0.6) ** 0.7 + (C > 0.05 ? Math.min(C, 0.2) * 0.55 : 0));
  };
  const versTexte = (L, C) => (L >= 0.74 ? L : 0.93 - 0.19 * (L / 0.74) ** 1.3 - Math.min(C, 0.2) * 0.5);
  const versBord = (L, C) => (L >= 0.4 ? 0.3 + 0.12 * ((1 - L) / 0.6) : 0.46) + Math.min(C, 0.2) * 0.5;

  function modifier([r, g, b, alpha], role) {
    const [L, x, y] = versLab([r, g, b]), C = Math.hypot(x, y);
    if (role === 'o') return L < 0.55 || C > 0.12 ? null : versRvb(0.25, x * 0.3, y * 0.3);
    if (role === 'f' || role === 'e' || role === 'g') {
      // Voile léger au survol : du noir transparent sur fond clair devient du blanc transparent sur fond sombre.
      if (alpha < 0.35 && !(role === 'g' && L > 0.6)) return L < 0.4 && C < 0.05 ? [255, 255, 255] : L > 0.6 && C < 0.05 ? null : versRvb(Math.max(L, 0.55), x, y);
      const n = versFond(L, C, role === 'e' && L > 0.9);
      return n === L ? null : versRvb(n, x, y);
    }
    const n = role === 'b' ? versBord(L, C) : versTexte(L, C);
    return n === L ? null : versRvb(n, x, y);
  }

  const memo = new Map();
  // Texte CSS d'une couleur -> texte CSS de son équivalent sombre. Renvoie le texte reçu si rien ne change.
  S.couleur = (texte, role) => {
    const cle = role + texte;
    let v = memo.get(cle);
    if (v === undefined) {
      const c = S.lire(texte), n = c && c[3] > 0 ? modifier(c, role) : null;
      v = n ? (c[3] < 1 ? `rgba(${n},${+c[3].toFixed(3)})` : `rgb(${n})`) : texte;
      if (memo.size > 20000) memo.clear();
      memo.set(cle, v);
    }
    return v;
  };
  S.luminance = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  S.contraste = (a, b) => { const x = S.luminance(a), y = S.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  S.clartePercue = (c) => versLab(c)[0];
  S.saturation = (c) => { const l = versLab(c); return Math.hypot(l[1], l[2]); };
  S.reglerFond = (nom) => { base = BASES[nom] || BASES.sombre; memo.clear(); S.FOND = `rgb(${versRvb(base[0], 0, 0)})`; S.TEXTE = 'rgb(230,230,230)'; S.MENU = `rgb(${versRvb(base[1] + 0.045, 0, 0)})`; };
  S.reglerFond('sombre');

  // Le :not(#_#_#_) ne change pas la sélection : il donne la priorité face aux règles « !important » du site.
  // Une même combinaison de couleurs ne crée qu'une règle, réutilisée par tous les éléments qui la portent.
  S.marqueur = (attribut) => {
    const feuille = S.feuille(), dico = new Map();
    return {
      feuille,
      get taille() { return dico.size; },
      marquer(el, regle) {
        if (!regle) { if (el.hasAttribute(attribut)) el.removeAttribute(attribut); return; }
        let n = dico.get(regle);
        if (!n) { dico.set(regle, n = String(dico.size + 1)); try { feuille.insertRule(`[${attribut}="${n}"]:not(#\\_#\\_#\\_){${regle}}`, feuille.cssRules.length); } catch {} }
        if (el.getAttribute(attribut) !== n) el.setAttribute(attribut, n);
      },
    };
  };

  /* ---------- Variables CSS « brutes » : --fond: 255 255 255, utilisées dans rgb(var(--fond)) ---------- */
  const N = '([\\d.]+)';
  const TRIPLE = new RegExp(`^\\s*${N}(%?)\\s*([,\\s])\\s*${N}(%?)\\s*[,\\s]\\s*${N}(%?)\\s*$`);
  const HSL = new RegExp(`^\\s*${N}(?:deg)?\\s*([,\\s])\\s*${N}%\\s*[,\\s]\\s*${N}%\\s*$`);
  S.estBrut = (v) => HSL.test(v) || TRIPLE.test(v);
  // fn : la fonction qui entoure la variable ailleurs dans le site (rgb, hsl, oklch…), si on la connaît.
  S.brut = (v, role, fn) => {
    let m = HSL.exec(v);
    if (m && (!fn || fn.startsWith('hsl'))) {
      const c = S.lire(`hsl(${m[1]}deg ${m[3]}% ${m[4]}%)`), n = c && modifier([c[0], c[1], c[2], 1], role);
      if (!n) return v;
      const [r, g, b] = n.map((x) => x / 255), M = Math.max(r, g, b), k = Math.min(r, g, b), d = M - k, l = (M + k) / 2;
      const t = d ? (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : +m[1], s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
      return [t.toFixed(1), `${(s * 100).toFixed(1)}%`, `${(l * 100).toFixed(1)}%`].join(m[2].trim() ? ', ' : ' ');
    }
    if (!(m = TRIPLE.exec(v))) return v;
    if (fn === 'oklch' || fn === 'oklab' || fn === 'lch' || fn === 'lab') {
      const c = S.lire(`${fn}(${v})`), n = c && modifier([c[0], c[1], c[2], 1], role);
      if (!n) return v;
      const [L, a, b] = versLab(n);
      if (fn === 'oklab') return `${L.toFixed(3)} ${a.toFixed(3)} ${b.toFixed(3)}`;
      if (fn === 'oklch') return `${L.toFixed(3)} ${Math.hypot(a, b).toFixed(3)} ${((Math.atan2(b, a) * 180) / Math.PI + 360).toFixed(1) % 360}`;
      return v;
    }
    const c = [+m[1], +m[4], +m[6]];
    if (m[2] || m[5] || m[7] || c.some((x) => x > 255)) return v;
    const n = modifier([...c, 1], role);
    return n ? n.join(m[3].trim() ? ', ' : ' ') : v;
  };

  /* ---------- Valeurs complètes : dégradés, var(), color-mix(), images SVG ---------- */
  const FONCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color']);
  const OPACITE = /^\s*(-?[\d.]+(?:%|deg)?)[\s,]+(-?[\d.]+%?)[\s,]+(-?[\d.]+%?)\s*[/,]\s*((?:var|calc)\(.*\))\s*$/s;
  const MOTS = new Set(['transparent', 'currentcolor', 'inherit', 'initial', 'unset', 'revert', 'none', 'auto', 'to', 'at', 'in', 'from', 'solid', 'left', 'right', 'top', 'bottom', 'center', 'circle', 'ellipse', 'srgb', 'repeat', 'inset', 'url', 'var']);
  const JETON = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\burl\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^)]*)\s*\)|#[0-9a-f]{3,8}\b|(?<![\w#.%-])-?[a-z][\w-]*\(?|--[\w-]+/gi;
  S.estCouleur = (mot) => !MOTS.has(mot.toLowerCase()) && !!S.lire(mot);

  function finParenthese(s, i) {
    for (let n = 1, q = ''; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(') n++; else if (c === ')' && !--n) return i;
    }
    return s.length;
  }
  S.finParenthese = finParenthese;

  const PREFIXE = '--sd-';
  const nomTeinte = S.nomTeinte = (nom, role) => PREFIXE + (role === 'e' || role === 'g' ? 'f' : role) + '-' + nom.slice(2);

  // ctx.type(nom) : 'couleur', 'autre' ou undefined si on ne sait pas encore ; ctx.entoure(nom, fn) : note l'usage ; ctx.base : adresse de la feuille.
  S.convertir = function convertir(v, role, ctx) {
    if (!/[#a-z]/i.test(v)) return v;
    let sortie = '', p = 0, m;
    JETON.lastIndex = 0;
    const re = new RegExp(JETON);
    re.lastIndex = 0;
    while ((m = re.exec(v))) {
      const j = m[0];
      let neuf = j, fin = m.index + j.length;
      if (j[0] === '#') neuf = S.couleur(j, role);
      else if (/^url\(/i.test(j)) neuf = adresse(j, role, ctx);
      else if (j[0] === '"' || j[0] === "'" || j.startsWith('--')) neuf = j;
      else if (j.endsWith('(')) {
        const f = finParenthese(v, fin), dedans = v.slice(fin, f), nom = j.slice(0, -1).toLowerCase();
        fin = Math.min(f + 1, v.length);
        if (nom === 'var') {
          const c = dedans.indexOf(','), n = (c < 0 ? dedans : dedans.slice(0, c)).trim(), repli = c < 0 ? null : convertir(dedans.slice(c + 1), role, ctx);
          const origine = repli === null ? `var(${n})` : `var(${n},${repli})`;
          neuf = ctx?.type?.(n) === 'autre' ? origine : `var(${nomTeinte(n, role)}, ${origine})`;
        } else if (FONCTIONS.has(nom)) {
          const a = OPACITE.exec(dedans);
          if (a) {
            const pleine = `${nom.replace(/a$/, '')}(${a[1]} ${a[2]} ${a[3]})`, c = S.lire(S.couleur(pleine, role));
            neuf = c ? `rgb(${c[0]} ${c[1]} ${c[2]} / ${a[4]})` : j + dedans + ')';
          } else if (/var\(|\bfrom\b|calc\(/i.test(dedans)) {
            const u = /^\s*var\(\s*(--[\w-]+)/.exec(dedans);
            if (u) ctx?.entoure?.(u[1], nom);
            neuf = j + convertir(dedans, role, ctx) + ')';
          } else neuf = S.couleur(v.slice(m.index, fin), role);
        } else neuf = j + convertir(dedans, nom.endsWith('gradient') && role !== 't' && role !== 'b' ? 'g' : role, ctx) + ')';
        re.lastIndex = fin;
      } else if (S.estCouleur(j)) neuf = S.couleur(j, role);
      sortie += v.slice(p, m.index) + neuf;
      p = fin;
    }
    return sortie + v.slice(p);
  };

  // Icônes SVG glissées dans le CSS (flèches de listes…) : noires, elles disparaîtraient sur un fond sombre.
  const svgFaits = new Map();
  function adresse(j, role, ctx) {
    const a = j.slice(4, -1).trim().replace(/^(["'])(.*)\1$/s, '$2');
    if (/^data:image\/svg\+xml/i.test(a) && a.length < 8000 && role !== 'o') {
      if (svgFaits.has(a)) return svgFaits.get(a) || j;
      let r = '';
      try {
        const [tete, ...corps] = a.split(','), b64 = /;base64/i.test(tete);
        const neuf = S.eclaircirSvg(b64 ? atob(corps.join(',')) : decodeURIComponent(corps.join(',')));
        if (neuf) r = `url("data:image/svg+xml,${encodeURIComponent(neuf)}")`;
      } catch {}
      svgFaits.set(a, r);
      return r || j;
    }
    if (ctx?.base && a && !/^(?:[a-z][\w+.-]*:|#|\/\/)/i.test(a)) try { return `url("${new URL(a, ctx.base).href}")`; } catch {}
    return j;
  }
  // Renvoie le SVG éclairci s'il n'est fait que de traits foncés et neutres, sinon null.
  S.eclaircirSvg = (texte) => {
    const COULEUR = /((?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*)(#[0-9a-f]{3,8}|rgba?\([^)]*\)|[a-z]+)/gi;
    const liste = [...texte.matchAll(COULEUR)].map((m) => m[2]).filter((c) => !/^(none|currentcolor|inherit|transparent|url|evenodd|nonzero)$/i.test(c));
    if (/<image|<linearGradient|<radialGradient/i.test(texte)) return null;
    for (const c of liste) { const v = S.lire(c); if (!v || S.clartePercue(v) > 0.62 || S.saturation(v) > 0.06) return null; }
    const neuf = texte.replace(COULEUR, (t, avant, c) => (S.lire(c) && !/^(none|transparent)$/i.test(c) ? avant + '#e0e0e0' : t)).replace(/currentcolor/gi, '#e0e0e0');
    return /<svg[^>]*\sfill=/i.test(neuf) ? neuf : neuf.replace(/<svg\b/i, '<svg fill="#e0e0e0"');
  };
})();
