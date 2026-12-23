// Réglages et table des extensions voisines, partagés par les pages, le menu et l'arrière-plan.
(() => {
  'use strict';
  const S = globalThis.SOMBRE ??= {};
  if (S.CLE) return;
  S.CLE = 'sd:settings';
  S.VUS = 'sd:seen';
  S.VOISINS = 'sd:voisins';

  // choix : { site: 'toujours' | 'jamais' } ; moteurs : { site: 'secours' | 'urgence' } quand le moteur principal s'affiche mal.
  S.reglages = (brut) => {
    const b = brut || {}, r = { actif: b.actif ?? b.enabled ?? true, fond: b.fond || 'sombre', choix: { ...b.choix }, moteurs: { ...b.moteurs } };
    for (const h of b.off || []) r.choix[h] ??= 'jamais'; // réglages de la version 1
    return r;
  };

  // trace : ce que l'extension laisse dans la page quand elle gère vraiment le thème.
  // Sans trace connue, il faut qu'elle soit installée, active et prévue pour ce site.
  S.TABLE_VOISINS = [
    { nom: 'Vitrail', motif: /^vitrail\b/i, sites: /(^|\.)(youtube\.com|twitch\.tv)$|^mail\.google\.com$/, trace: 'html[data-vitrail]' },
    { nom: 'SpoPlus', motif: /^spoplus\b/i, id: 'ijkboaojikgaanlgigobkmbpnjgjljnc', sites: /^open\.spotify\.com$/ },
    { nom: 'Enhancer for YouTube', motif: /^enhancer for youtube/i, id: 'ponfpcnoihfmfllpaingbgckeeldkhle', sites: /(^|\.)youtube\.com$/, trace: 'link[href^="chrome-extension://ponfpcnoihfmfllpaingbgckeeldkhle/"][href*="theme"], #efyt-custom-theme', facultative: true },
    { nom: 'Dark Reader', motif: /^dark reader/i, trace: 'html[data-darkreader-mode], meta[name="darkreader"], style.darkreader', facultative: true },
    { nom: 'Stylus', motif: /^stylus\b/i, trace: 'style.stylus, style[id^="stylus-"]', facultative: true },
  ];
})();
