// Voisins : une autre extension s'occupe-t-elle déjà des couleurs de ce site ?
(() => {
  'use strict';
  const S = globalThis.SOMBRE;
  // Renvoie { nom } si la réponse est sûre, { attendu } si l'extension est prévue ici mais pas encore visible, sinon null.
  S.voisin = (hote, actives) => {
    let attendu = null;
    for (const v of S.TABLE_VOISINS) {
      if (v.trace && document.querySelector(v.trace)) return { nom: v.nom };
      if (v.sites && !v.sites.test(hote)) continue;
      if (v.trace) {
        if (!v.facultative && actives.includes(v.nom)) attendu = v.nom;
      } else if (actives.includes(v.nom)) return { nom: v.nom };
    }
    return attendu ? { attendu } : null;
  };
  // Traces à surveiller : une extension peut s'allumer ou se couper pendant qu'on regarde la page.
  S.ATTRIBUTS_VOISINS = ['data-vitrail', 'data-darkreader-mode'];
})();
