// Aiguilleur : pose les questions dans l'ordre et retient la réponse de chaque site.
//  1. choix de l'utilisateur   2. autre extension   3. site déjà sombre   4. site en train de changer   -> sinon on repeint.
// Les moteurs de peinture ne sont chargés dans la page que si la réponse finale est « repeindre ».
(() => {
  'use strict';
  if (!/^https?:$/.test(location.protocol) || !(document.documentElement instanceof HTMLElement)) return;
  const S = globalThis.SOMBRE;
  const racine = document.documentElement;
  const HAUT = window === window.top;
  const HOTE = location.hostname;
  const debut = performance.now();
  let reglages = S.reglages(), vus = {}, actives = [], parent = null, pret = false;
  let etat = { qui: 'attente' };
  S.contexte = () => ({ hote: HOTE, reglages, haut: HAUT });

  /* ---------- Feuilles de l'extension : posées par le navigateur, la politique de sécurité du site ne les bloque pas ---------- */
  const nos = S.nos = new Set();
  S.feuille = (css = '') => { const f = new CSSStyleSheet({ media: 'screen' }); if (css) f.replaceSync(css); nos.add(f); return f; };
  S.poser = (f, racineCible = document) => { if (!racineCible.adoptedStyleSheets.includes(f)) racineCible.adoptedStyleSheets = [...racineCible.adoptedStyleSheets, f]; };
  S.oter = (f, racineCible = document) => { if (racineCible.adoptedStyleSheets.includes(f)) racineCible.adoptedStyleSheets = racineCible.adoptedStyleSheets.filter((x) => x !== f); };
  const fige = S.feuille('*,*::before,*::after{transition:none!important}');
  // Fait un changement d'un coup : sans cela, les sites animent le passage du blanc au noir.
  S.dUnCoup = (fn) => {
    S.poser(fige);
    void getComputedStyle(racine).color;
    try { return fn(); } finally { void getComputedStyle(racine).color; requestAnimationFrame(() => S.oter(fige)); }
  };
  // Mesure la page telle que le site l'a dessinée, sans nos couleurs. Rien ne s'affiche entre-temps.
  function sansNous(fn) {
    if (!racine.hasAttribute('data-sombre')) return fn();
    return S.dUnCoup(() => {
      const coupees = [...nos].filter((f) => f !== fige && !f.disabled);
      for (const f of coupees) f.disabled = true;
      try { return fn(); } finally { for (const f of coupees) f.disabled = false; }
    });
  }

  /* ---------- Voile : fond sombre immédiat, le temps que les vraies couleurs soient calculées ---------- */
  let voile = null, finVoile = 0;
  const FONDS = { noir: '#000', sombre: '#141414', anthracite: '#242424' };
  S.voiler = () => {
    if (voile) return;
    const f = FONDS[reglages.fond] || FONDS.sombre;
    voile = S.feuille(`html{color-scheme:dark!important}html,body{background-color:${f}!important}body,body :not(iframe,img,video,canvas,picture,source,svg,svg *,embed,object){border-color:#3a3a3a!important;color:#e4e4e4!important}body :not(iframe,img,video,canvas,picture,source,svg,svg *,embed,object){background-color:transparent!important}`);
    S.poser(voile);
    if (!racine.hasAttribute('data-sombre')) racine.setAttribute('data-sombre', 'voile');
    S.garderVoile(3000);
  };
  // Ordinateur chargé : le voile attend que les couleurs soient prêtes, sans jamais rester plus longtemps que prévu.
  S.garderVoile = (ms) => { clearTimeout(finVoile); if (voile) finVoile = setTimeout(S.devoiler, ms); };
  S.devoiler = () => {
    if (!voile) return;
    clearTimeout(finVoile);
    S.dUnCoup(() => { S.oter(voile); nos.delete(voile); voile = null; if (racine.getAttribute('data-sombre') === 'voile') racine.removeAttribute('data-sombre'); });
  };

  /* ---------- Échanges avec l'arrière-plan ---------- */
  S.demander = (message) => new Promise((res) => {
    try { chrome.runtime.sendMessage(message, (r) => { void chrome.runtime.lastError; res(r); }); } catch { res(undefined); }
  });
  let dernierEtat = '';
  function annoncer() {
    const e = { type: 'etat', qui: etat.qui, nom: etat.nom, moteur: racine.getAttribute('data-sombre'), hote: HOTE };
    const s = JSON.stringify(e);
    if (s === dernierEtat) return;
    dernierEtat = s;
    if (HAUT) S.demander(e);
  }
  S.annoncer = annoncer;

  function retenir(v) {
    if (!HAUT || vus[HOTE] === v) return;
    delete vus[HOTE];
    vus[HOTE] = v;
    const c = Object.keys(vus);
    for (const k of c.slice(0, Math.max(0, c.length - 400))) delete vus[k];
    try { chrome.storage.local.set({ [S.VUS]: vus }); } catch {}
  }

  /* ---------- Repeindre ou se retirer ---------- */
  let charge = null, peint = false;
  async function peindre() {
    if (peint) return;
    peint = true;
    if (document.readyState === 'loading' || !racine.hasAttribute('data-sombre')) S.voiler();
    charge ??= S.relais ? Promise.resolve() : S.demander({ type: 'charger' });
    await charge;
    if (!peint) return;
    if (!S.relais) { peint = false; charge = null; S.devoiler(); return; }
    S.relais.demarrer(reglages.moteurs[HOTE]);
    annoncer();
  }
  function retirer() {
    const actif = peint;
    peint = false;
    if (actif && S.relais) S.dUnCoup(() => S.relais.arreter());
    S.devoiler();
  }

  function decider(qui, nom) {
    etat = { qui, nom };
    if (qui === 'clair' || qui === 'toujours') peindre(); else retirer();
    if (qui === 'clair' || qui === 'sombre' || qui === 'voisin') retenir(qui === 'clair' ? 'light' : 'dark');
    annoncer();
  }

  function evaluer(remesurer = true) {
    if (!pret) return;
    if (!reglages.actif) return decider('coupe');
    if (!HAUT) {
      // Un cadre intégré suit la page qui le contient.
      if (!parent) return;
      if (parent.qui === 'coupe' || parent.qui === 'jamais' || parent.qui === 'voisin' || parent.qui === 'attente') return decider(parent.qui, parent.nom);
    }
    const choix = reglages.choix[HOTE];
    if (choix === 'jamais') return decider('jamais');
    if (choix === 'toujours') return decider('toujours');
    const v = S.voisin(HOTE, actives);
    if (v?.nom) return decider('voisin', v.nom);
    if (v?.attendu && performance.now() - debut < 2500) return bientot(300);
    if (!document.body || (peint && !remesurer)) return;
    const m = sansNous(S.mesurer);
    if (m.etat === 'transparent') return decider(parent?.qui === 'clair' || parent?.qui === 'toujours' ? 'clair' : 'sombre');
    decider(m.etat);
  }
  let minuteur = 0;
  const bientot = (ms = 250) => { clearTimeout(minuteur); minuteur = setTimeout(evaluer, ms); };

  /* ---------- Surveillance ---------- */
  const THEME = /dark|night|nuit|sombre|light|clair|theme|mode|skin|scheme|contrast/i;
  const jetons = (e) => ({ classe: new Set((e.getAttribute('class') || '').split(/\s+/)), style: (e.getAttribute('style') || '').replace(/[^;]*(?:width|height|top|left|overflow|padding|margin|transform|--vh)[^;]*;?/g, '') });
  function surveiller() {
    const avant = new Map([racine, document.body].filter(Boolean).map((e) => [e, jetons(e)]));
    const mo = new MutationObserver((ms) => {
      for (const m of ms) {
        const e = m.target, a = m.attributeName;
        if (S.ATTRIBUTS_VOISINS.includes(a)) return bientot(60);
        if (a !== 'class' && a !== 'style') return bientot();
        const x = avant.get(e), y = jetons(e);
        avant.set(e, y);
        if (a === 'style' ? x?.style !== y.style : [...y.classe].some((c) => !x?.classe.has(c) && THEME.test(c)) || [...(x?.classe || [])].some((c) => !y.classe.has(c) && THEME.test(c))) return bientot();
      }
    });
    const options = { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-bs-theme', 'data-color-mode', 'data-mode', 'data-color-scheme', 'theme', ...S.ATTRIBUTS_VOISINS] };
    for (const e of avant.keys()) mo.observe(e, options);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => bientot(100));
  }
  function pageLue() {
    evaluer();
    surveiller();
    addEventListener('load', () => bientot(100), { once: true });
    // Certains sites changent de thème après coup : on revérifie deux fois, puis seulement au moindre signal.
    setTimeout(evaluer, 900);
    setTimeout(evaluer, 2700);
  }

  // La lecture des réglages prend quelques millisecondes : on voile tout de suite, et on retire si le site ne doit pas être touché.
  if (HAUT && document.readyState === 'loading') S.voiler();
  try {
    chrome.storage.onChanged.addListener((c, zone) => {
      if (zone !== 'local' || !(c[S.CLE] || c[S.VOISINS])) return;
      if (c[S.VOISINS]) actives = c[S.VOISINS].newValue || [];
      if (c[S.CLE]) {
        const avant = reglages;
        reglages = S.reglages(c[S.CLE].newValue);
        // Autre fond ou autre moteur demandé : on repart de zéro sur cette page.
        if (peint && (avant.fond !== reglages.fond || avant.moteurs[HOTE] !== reglages.moteurs[HOTE])) retirer();
      }
      evaluer();
    });
    chrome.runtime.onMessage.addListener((m, _e, repondre) => {
      if (m?.type === 'statut' && HAUT) repondre({ ...etat, moteur: racine.getAttribute('data-sombre'), bilan: S.relais?.bilan?.() });
      else if (m?.type === 'parent' && !HAUT && m.etat) { parent = m.etat; evaluer(); }
    });
    chrome.storage.local.get([S.CLE, S.VUS, S.VOISINS], (r) => {
      reglages = S.reglages(r[S.CLE]);
      vus = r[S.VUS] || {};
      actives = r[S.VOISINS] || [];
      pret = true;
      if (!HAUT) S.demander({ type: 'parent' }).then((e) => { parent = e || { qui: 'attente' }; if (document.body) evaluer(); });
      else if (document.readyState === 'loading') {
        const choix = reglages.choix[HOTE], v = S.voisin(HOTE, actives);
        S.devoiler();
        if (reglages.actif && choix !== 'jamais' && !(choix !== 'toujours' && (v || vus[HOTE] === 'dark'))) {
          S.voiler();
          if (choix === 'toujours' || vus[HOTE] === 'light') decider(choix || 'clair');
        }
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pageLue, { once: true });
      else pageLue();
    });
  } catch {}
})();
