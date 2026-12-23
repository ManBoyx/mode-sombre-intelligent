const S = globalThis.SOMBRE, $ = (id) => document.getElementById(id);
const el = (t, texte, props = {}) => Object.assign(document.createElement(t), texte == null ? {} : { textContent: texte }, props);
const SITES = { Vitrail: 'YouTube, Twitch et Gmail', SpoPlus: 'Spotify', 'Enhancer for YouTube': 'YouTube, si un de ses thèmes est actif', 'Dark Reader': 'Les pages où il est allumé', Stylus: 'Les pages où un de ses styles est appliqué' };
let r;
const garder = () => chrome.storage.local.set({ [S.CLE]: r });

function liste(nom, valeur, options, change) {
  const s = el('select', null, { ariaLabel: nom });
  for (const [v, t] of options) s.append(el('option', t, { value: v, selected: v === valeur }));
  s.addEventListener('change', () => change(s.value));
  return s;
}
function afficher(voisins) {
  const hotes = [...new Set([...Object.keys(r.choix), ...Object.keys(r.moteurs)])].sort();
  $('regles').replaceChildren(...hotes.map((h) => {
    const l = el('div', null, { className: 'ligne' }), x = el('button', 'Ôter', { type: 'button', ariaLabel: `Remettre ${h} en automatique` });
    x.style.cssText = 'font-size:13px';
    x.addEventListener('click', () => { delete r.choix[h]; delete r.moteurs[h]; garder(); afficher(voisins); });
    l.append(el('b', h),
      liste(`Réglage de ${h}`, r.choix[h] || 'auto', [['auto', 'Automatique'], ['toujours', 'Toujours repeindre'], ['jamais', 'Ne pas toucher']], (v) => { if (v === 'auto') delete r.choix[h]; else r.choix[h] = v; garder(); }),
      liste(`Moteur de ${h}`, r.moteurs[h] || 'principal', [['principal', 'Moteur principal'], ['secours', 'Moteur de secours'], ['urgence', "Moteur d'urgence"]], (v) => { if (v === 'principal') delete r.moteurs[h]; else r.moteurs[h] = v; garder(); }), x);
    return l;
  }));
  if (!hotes.length) $('regles').append(el('p', "Aucun pour l'instant. Ouvre le menu de l'extension sur un site pour le régler.", { className: 'vide' }));
  $('voisins').replaceChildren(...voisins.map((v) => { const l = el('div', null, { className: 'voisin' }); l.append(el('b', v), el('span', SITES[v] || '')); return l; }));
  if (!voisins.length) $('voisins').append(el('p', "Aucune trouvée parmi tes extensions actives.", { className: 'vide' }));
}
(async () => {
  const d = await chrome.storage.local.get([S.CLE, S.VOISINS]);
  r = S.reglages(d[S.CLE]);
  afficher(d[S.VOISINS] || []);
})();
