const S = globalThis.SOMBRE, $ = (id) => document.getElementById(id);
let r, hote = '', onglet = null;

const garder = () => chrome.storage.local.set({ [S.CLE]: r });
const NOMS = { principal: 'principal', secours: 'de secours', urgence: "d'urgence" };

function dire(ton, titre, raison) { $('etat').dataset.ton = ton; $('titre').textContent = titre; $('raison').textContent = raison; }

async function afficher() {
  const s = hote && r.actif ? await chrome.tabs.sendMessage(onglet.id, { type: 'statut' }, { frameId: 0 }).catch(() => null) : null;
  const m = s?.moteur, repeint = !!s && (s.qui === 'clair' || s.qui === 'toujours');
  $('hote').textContent = hote;
  if (!r.actif) dire('coupe', 'Mode sombre coupé', "Aucun site n'est modifié.");
  else if (!hote) dire('coupe', 'Page non gérée', "Le navigateur interdit aux extensions de modifier cette page.");
  else if (!s) dire('coupe', 'Page à recharger', "Recharge la page pour que l'extension l'analyse.");
  else if (s.qui === 'voisin') dire('calme', `${s.nom} s'en occupe`, `Le mode sombre s'est retiré pour laisser ${s.nom} régler les couleurs.`);
  else if (s.qui === 'jamais') dire('calme', 'Page laissée telle quelle', "C'est ton choix pour ce site.");
  else if (s.qui === 'sombre') dire('calme', 'Déjà sombre', "Le site a son propre thème sombre. Rien n'est modifié.");
  else if (repeint) dire('repeint', 'Page repeinte', `Moteur ${NOMS[m] || 'principal'}${s.bilan?.motif && s.bilan.motif !== 'choisi pour ce site' ? `, pris en relais : ${s.bilan.motif}` : ''}. Photos intactes.`);
  else dire('coupe', 'Analyse en cours', 'Encore un instant.');
  $('site').hidden = !hote || !r.actif;
  $('moteur').hidden = !repeint;
  for (const b of document.querySelectorAll('[data-choix]')) b.setAttribute('aria-pressed', (r.choix[hote] || 'auto') === b.dataset.choix);
  for (const b of document.querySelectorAll('[data-moteur]')) b.setAttribute('aria-pressed', (r.moteurs[hote] || m || 'principal') === b.dataset.moteur);
  for (const b of document.querySelectorAll('[data-fond]')) b.setAttribute('aria-pressed', r.fond === b.dataset.fond);
  $('couper').textContent = r.actif ? 'Couper partout' : 'Rallumer';
}
async function changer() { await garder(); await afficher(); setTimeout(afficher, 500); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.choix) { if (b.dataset.choix === 'auto') delete r.choix[hote]; else r.choix[hote] = b.dataset.choix; }
  else if (b.dataset.moteur) { if (b.dataset.moteur === 'principal') delete r.moteurs[hote]; else r.moteurs[hote] = b.dataset.moteur; }
  else if (b.dataset.fond) r.fond = b.dataset.fond;
  else if (b.id === 'couper') r.actif = !r.actif;
  else { chrome.runtime.openOptionsPage(); return; }
  changer();
});

(async () => {
  r = S.reglages((await chrome.storage.local.get(S.CLE))[S.CLE]);
  [onglet] = await chrome.tabs.query({ active: true, currentWindow: true });
  try { const u = new URL(onglet.url); if (/^https?:$/.test(u.protocol)) hote = u.hostname; } catch {}
  await afficher();
  setTimeout(afficher, 900);
})();
