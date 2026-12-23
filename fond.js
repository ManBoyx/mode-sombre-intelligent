// Arrière-plan : liste les extensions voisines, charge les moteurs à la demande et relit les feuilles des autres serveurs.
importScripts('commun.js');
const S = globalThis.SOMBRE;
const MOTEURS = ['cadence', 'couleurs', 'repeint', 'secours', 'urgence', 'images', 'menus', 'relais'].map((n) => `sous-moteurs/${n}.js`);

async function lister() {
  const toutes = await chrome.management.getAll();
  const noms = S.TABLE_VOISINS.filter((v) => toutes.some((e) => e.enabled && e.type === 'extension' && (e.id === v.id || v.motif.test(e.name)))).map((v) => v.nom);
  const avant = (await chrome.storage.local.get(S.VOISINS))[S.VOISINS];
  if (JSON.stringify(avant) !== JSON.stringify(noms)) await chrome.storage.local.set({ [S.VOISINS]: noms });
}
for (const e of ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled']) chrome.management[e].addListener(() => lister());
chrome.runtime.onInstalled.addListener(() => lister());
chrome.runtime.onStartup.addListener(() => lister());
lister();

/* ---------- Relire une feuille de style ou une image ---------- */
const PRIVE = /^(localhost|.*\.local|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[|0\.)/i;
// Une page publique ne doit pas pouvoir nous faire lire une adresse du réseau de la maison.
function permis(url, origine) {
  try { const u = new URL(url), o = new URL(origine); return /^https?:$/.test(u.protocol) && (!PRIVE.test(u.hostname) || PRIVE.test(o.hostname)); } catch { return false; }
}
async function css(url, origine, prof = 0) {
  if (!permis(url, origine)) return null;
  const r = await fetch(url, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(8000) });
  if (!r.ok || !permis(r.url, origine) || !/css|text\/plain/i.test(r.headers.get('content-type') || 'text/css')) return null;
  let t = await r.text();
  if (t.length > 6e6) return null;
  t = t.replace(/url\(\s*(["']?)(?!data:|#|[a-z][\w+.-]*:|\/\/)([^"')]+)\1\s*\)/gi, (m, _g, u) => { try { return `url("${new URL(u.trim(), r.url).href}")`; } catch { return m; } });
  if (prof < 3 && /@import/i.test(t.slice(0, 20000))) {
    const l = [...t.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?\s*([^;]*);/gi)].slice(0, 20);
    for (const m of l) {
      let c = null;
      try { c = await css(new URL(m[1], r.url).href, origine, prof + 1); } catch {}
      const media = m[2].replace(/\b(layer(\([^)]*\))?|supports\([^)]*\))/gi, '').trim();
      t = t.replace(m[0], c ? (media ? `@media ${media}{${c}}` : c) : '');
    }
  }
  return t;
}
const vues = new Map();
async function image(url, origine) {
  if (vues.has(url)) return vues.get(url);
  if (!url.startsWith('data:image/') && !permis(url, origine)) return null;
  const r = await fetch(url, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const b = await r.blob();
  let v;
  if (/svg/i.test(b.type)) v = b.size < 60000 ? { svg: await b.text() } : null;
  else if (b.size > 400000 || /jpe?g/i.test(b.type)) v = null; // une photo n'a pas de fond transparent
  else {
    const im = await createImageBitmap(b, { resizeWidth: 48, resizeHeight: 48, resizeQuality: 'medium' });
    const cx = new OffscreenCanvas(48, 48).getContext('2d');
    cx.drawImage(im, 0, 0);
    const d = cx.getImageData(0, 0, 48, 48).data;
    let vides = 0, pleins = 0, fonces = 0, clairs = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) { vides++; continue; }
      if (d[i + 3] < 160) continue;
      pleins++;
      const l = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255, s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
      if (l > 0.85) clairs++; else if (l < 0.33 && s < 70) fonces++;
    }
    v = { fonce: vides / 2304 > 0.15 && pleins > 20 && fonces / pleins >= 0.35 && clairs / pleins <= 0.04 };
  }
  if (vues.size > 500) vues.clear();
  vues.set(url, v);
  return v;
}

// Clarté moyenne d'une photo sur une grille de 8 × 8, pour savoir si un texte posé dessus doit être foncé.
async function zones(url, origine) {
  if (!url.startsWith('data:image/') && !permis(url, origine)) return null;
  const r = await fetch(url, { credentials: 'omit', cache: 'force-cache', signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const im = await createImageBitmap(await r.blob(), { resizeWidth: 8, resizeHeight: 8, resizeQuality: 'medium' });
  const cx = new OffscreenCanvas(8, 8).getContext('2d');
  cx.drawImage(im, 0, 0);
  const d = cx.getImageData(0, 0, 8, 8).data;
  // Une zone transparente laisse voir notre fond sombre.
  return Array.from({ length: 64 }, (_, i) => ((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255) * (d[i * 4 + 3] / 255));
}

/* ---------- Messages des pages ---------- */
chrome.runtime.onMessage.addListener((m, de, repondre) => {
  const onglet = de.tab?.id;
  if (de.id !== chrome.runtime.id || onglet === undefined) return;
  const dire = (p) => { p.then(repondre, () => repondre(null)); return true; };
  if (m.type === 'charger') return dire(chrome.scripting.executeScript({ target: { tabId: onglet, frameIds: [de.frameId] }, files: MOTEURS, injectImmediately: true }).then(() => true));
  if (m.type === 'css') return dire(css(m.url, de.url).then((texte) => ({ texte })));
  if (m.type === 'image') return dire(image(m.url, de.url));
  if (m.type === 'zones') return dire(zones(m.url, de.url).then((z) => ({ zones: z })));
  if (m.type === 'parent') return dire(chrome.tabs.sendMessage(onglet, { type: 'statut' }, { frameId: 0 }));
  if (m.type === 'etat' && de.frameId === 0) {
    const actif = m.qui === 'clair' || m.qui === 'toujours';
    chrome.action.setBadgeText({ tabId: onglet, text: actif ? 'ON' : '' }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId: onglet, color: '#ffffff' }).catch(() => {});
    chrome.action.setBadgeTextColor({ tabId: onglet, color: '#000000' }).catch(() => {});
    chrome.tabs.sendMessage(onglet, { type: 'parent', etat: { qui: m.qui, nom: m.nom } }).catch(() => {}); // cadres intégrés
  }
});

chrome.commands.onCommand.addListener(async (c) => {
  if (c !== 'toggle-site') return;
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  let hote = '';
  try { hote = new URL(t.url).hostname; } catch {}
  if (!hote) return;
  const r = S.reglages((await chrome.storage.local.get(S.CLE))[S.CLE]);
  if (r.choix[hote] === 'jamais') delete r.choix[hote]; else r.choix[hote] = 'jamais';
  await chrome.storage.local.set({ [S.CLE]: r });
});
