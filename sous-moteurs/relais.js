// Relais : lance le moteur principal, contrôle le résultat à l'écran, et passe au suivant s'il a échoué.
//   principal (recalcul des règles)  ->  secours (élément par élément)  ->  urgence (négatif)
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  if (S.relais) return;
  const C = S.cadence, racine = document.documentElement;
  const SUITE = { principal: 'secours', secours: 'urgence' };
  let course = 0, bilan = {};
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const delai = (p, ms, quoi) => Promise.race([p, pause(ms).then(() => { throw new Error(quoi); })]);

  const enCours = () => [...document.querySelectorAll('link[rel~="stylesheet"][href]')].some((l) => !l.sheet && !l.disabled && (!l.media || matchMedia(l.media).matches));
  async function pageHabillee(max) {
    const t = performance.now();
    while ((document.readyState === 'loading' || enCours()) && performance.now() - t < max) await pause(40);
  }
  // La page est-elle vraiment sombre maintenant ? Mesure faite avec nos couleurs en place.
  const reussi = () => { const m = S.mesurer(); return m.etat !== 'clair' || m.part >= 0.5; };

  function eteindre() {
    for (const n of ['menus', 'images', 'urgence', 'secours']) S[n].arreter();
    if (S.repeint.racines) S.repeint.arreter();
  }
  async function lancer(niveau, motif) {
    const moi = ++course, vivant = () => moi === course;
    S.dUnCoup(eteindre);
    bilan = { moteur: niveau, motif, ms: 0 };
    racine.setAttribute('data-sombre', niveau);
    C.tranche = 12; C.travail = 0;
    S.reglerFond(S.contexte().reglages.fond);
    S.annoncer();
    try {
      if (niveau === 'principal') {
        S.garderVoile(12000);
        await delai(S.repeint.demarrer(S.contexte().reglages.fond), 8000, 'page trop lourde');
        if (!vivant()) return;
        await pageHabillee(2500);
        S.repeint.relire(); await pause(20); await C.file;
        if (!vivant()) return;
        S.devoiler();
        C.tranche = 4;
        await S.secours.demarrer({ complet: false });
      } else if (niveau === 'secours') {
        await pageHabillee(2500);
        if (!vivant()) return;
        // Le voile fausserait la lecture des couleurs : on le retire juste avant.
        S.devoiler();
        await delai(S.secours.demarrer({ complet: true }), 8000, 'page trop lourde');
        C.tranche = 4;
      } else {
        await pageHabillee(2500);
        if (!vivant()) return;
        S.devoiler();
        await S.urgence.demarrer();
        C.tranche = 4;
        bilan.ms = Math.round(C.travail);
        return;
      }
      if (!vivant()) return;
      S.images.demarrer(); S.menus.demarrer();
      bilan.ms = Math.round(C.travail);
      // Contrôle tout de suite, puis une fois la page entièrement chargée.
      for (const attente of [150, 1500]) {
        await pause(attente);
        if (!vivant()) return;
        if (!document.hidden && !reussi()) throw new Error('page encore claire');
      }
    } catch (e) {
      if (vivant() && SUITE[niveau]) return lancer(SUITE[niveau], String(e?.message || e).slice(0, 120));
      S.devoiler();
    }
  }

  S.relais = {
    demarrer(impose) { lancer(impose || 'principal', impose ? 'choisi pour ce site' : undefined); },
    arreter() { course++; eteindre(); racine.removeAttribute('data-sombre'); bilan = {}; },
    nouveau(n) { if (S.repeint.racines) S.secours.examiner(n); S.images.examiner(n); },
    bilan: () => ({ ...bilan, corriges: S.secours.corriges, ...(S.repeint.racines ? S.repeint.bilan : {}) }),
  };
})();
