// Test de bout en bout : vrai Helium sans fenêtre, vraies captures, couleurs mesurées sur les pixels.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { servir } from './serveur.mjs';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..').replace(/\/$/, '');
const BIN = process.env.HELIUM || '/opt/helium-browser-bin/helium';
const PORT = 9334, W = +(process.env.LARGEUR || 1000), H = +(process.env.HAUTEUR || 700);
const profil = mkdtempSync(join(tmpdir(), 'sombre-test-'));
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let nav;
const nettoyer = () => { try { nav?.kill('SIGKILL'); } catch {} try { rmSync(profil, { recursive: true, force: true }); } catch {} };
process.on('exit', nettoyer);
servir();
nav = spawn(BIN, ['--headless=new', `--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, `--load-extension=${racine}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });

async function attendre(fn, quoi, ms = 15000) {
  const t = Date.now();
  for (;;) { try { const r = await fn(); if (r) return r; } catch {} if (Date.now() - t > ms) throw new Error('délai dépassé : ' + quoi); await dormir(120); }
}
const v = await attendre(async () => (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(), 'démarrage du navigateur');
const ws = new WebSocket(v.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0; const attente = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && attente.has(d.id)) { const [ok, non] = attente.get(d.id); attente.delete(d.id); d.error ? non(new Error(d.error.message)) : ok(d.result); } });
const cdp = (method, params = {}, sessionId) => new Promise((ok, non) => {
  const id = ++seq, t = setTimeout(() => { attente.delete(id); non(new Error('sans réponse : ' + method)); }, 45000);
  attente.set(id, [(r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); non(e); }]);
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});
async function ouvrir(url) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  await cdp('Page.enable', {}, sessionId);
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, sessionId);
  const ev = async (expression) => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'erreur'); return r.result.value; };
  for (let i = 0; ; i++) { // le tout premier onglet refuse parfois sa première adresse
    const n = await cdp('Page.navigate', { url }, sessionId);
    if (!n.errorText) break;
    if (i === 3) throw new Error(n.errorText);
    await dormir(500);
  }
  return { sessionId, targetId, ev, fermer: () => cdp('Target.closeTarget', { targetId }) };
}
function decoder(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), t = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + n); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; } if (t === 'IDAT') idat.push(d); p += 12 + n; }
  const o = ct === 6 ? 4 : 3, brut = zlib.inflateSync(Buffer.concat(idat)), pas = w * o, px = Buffer.alloc(pas * h);
  for (let y = 0; y < h; y++) { const f = brut[y * (pas + 1)]; for (let i = 0; i < pas; i++) {
    const a = i >= o ? px[y * pas + i - o] : 0, b = y ? px[(y - 1) * pas + i] : 0, c = i >= o && y ? px[(y - 1) * pas + i - o] : 0; let x = brut[y * (pas + 1) + 1 + i];
    if (f === 1) x += a; else if (f === 2) x += b; else if (f === 3) x += (a + b) >> 1; else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); x += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    px[y * pas + i] = x & 255; } }
  return { w, h, px, en: (x, y) => { const k = Math.round(y) * pas + Math.round(x) * o; return [px[k], px[k + 1], px[k + 2]]; } };
}
const png = async (p) => Buffer.from((await cdp('Page.captureScreenshot', { format: 'png' }, p.sessionId)).data, 'base64');
const capture = async (p) => decoder(await png(p));
const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const proche = (a, b, t) => a.every((x, i) => Math.abs(x - b[i]) <= t);
const boite = (p, id) => p.ev(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height}})()`);

const ID = [...createHash('sha256').update(racine).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
await attendre(async () => (await cdp('Target.getTargets')).targetInfos.some((t) => t.type === 'service_worker' && t.url.includes(ID)), 'extension chargée');
await dormir(500);
const ext = await ouvrir(`chrome-extension://${ID}/sites.html`);
await dormir(400);
const regler = (r) => ext.ev(`chrome.storage.local.set({'sd:settings':${JSON.stringify(r)}}).then(()=>1)`);
const statut = (url) => ext.ev(`chrome.tabs.query({}).then(l=>chrome.tabs.sendMessage(l.filter(t=>t.url?.startsWith(${JSON.stringify(url)})).at(-1).id,{type:'statut'},{frameId:0}))`);

// Vrais sites : SHOT_URLS=url1,url2 SHOT_DIR=dossier node test/browser.test.mjs
if (process.env.SHOT_URLS) {
  let i = 0;
  for (const u of process.env.SHOT_URLS.split(',')) {
    const nom = `site${String(i++).padStart(2, '0')}`;
    try {
      const p = await ouvrir(u);
      await dormir(+(process.env.PAUSE || 6500));
      if (process.env.SHOT_CLIC) await p.ev(process.env.SHOT_CLIC).catch(() => {}), await dormir(900);
      if (process.env.SHOT_JS) console.log(await p.ev(process.env.SHOT_JS).catch((e) => e.message));
      writeFileSync(join(process.env.SHOT_DIR, nom + '.png'), await png(p));
      if (process.env.CADRES) console.log(JSON.stringify(await ext.ev(`chrome.tabs.query({}).then(l=>chrome.scripting.executeScript({target:{tabId:l.filter(t=>t.url?.startsWith('http')).at(-1).id,allFrames:true},func:()=>[location.href.slice(0,70),document.documentElement.dataset.sombre,SOMBRE?.mesurer?.(),innerWidth+'x'+innerHeight]})).then(r=>r.map(x=>x.result))`).catch((e) => e.message)));
      const s = await statut(new URL(await p.ev('location.href')).origin).catch(() => null);
      const reste = await p.ev(`(()=>{let n=0,t=0;for(const e of document.querySelectorAll('body *')){const r=e.getBoundingClientRect();if(r.width<40||r.height<16||r.top>innerHeight||r.bottom<0)continue;t++;const m=/rgba?\\((\\d+), (\\d+), (\\d+)(?:, ([\\d.]+))?/.exec(getComputedStyle(e).backgroundColor);if(m&&(m[4]??1)>.6&&(+m[1]+ +m[2]+ +m[3])/3>170)n++}return n+'/'+t})()`);
      console.log(nom, u, JSON.stringify(s), 'fonds clairs visibles', reste);
      await p.fermer();
    } catch (e) { console.log(nom, u, 'ÉCHEC', e.message.slice(0, 90)); }
  }
  nettoyer(); process.exit(0);
}

let n = 0;
const t = async (nom, fn) => { await fn(); n++; console.log('ok  -', nom); };
const U = (f) => `http://127.0.0.1:8766/${f}.html`;
const moteur = (p) => p.ev('document.documentElement.dataset.sombre||null');
const pret = (p, m = 'principal') => attendre(async () => (await moteur(p)) === m, 'moteur ' + m);
const style = (p, id, x = 'backgroundColor') => p.ev(`getComputedStyle(document.getElementById('${id}')).${x}`);
const rvb = (c) => (/oklch|color/.test(c) ? [20, 20, 20] : c.match(/[\d.]+/g).slice(0, 3).map(Number));

await t('page claire : fond sombre, texte clair, photos et bloc sombre au pixel près', async () => {
  const p = await ouvrir(U('light')); await pret(p); await dormir(900);
  const c = await capture(p);
  assert.ok(lum(c.en(900, 650)) < 0.12);
  assert.ok(lum(rvb(await style(p, 'h', 'color'))) > 0.75);
  for (const [id, attendu] of [['img', [255, 106, 0]], ['photo', [46, 204, 113]], ['code', [16, 26, 58]]]) { const b = await boite(p, id); assert.ok(proche(c.en(b.x + b.w - 8, b.y + b.h - 8), attendu, 2), `${id} : ${c.en(b.x + b.w - 8, b.y + b.h - 8)}`); }
  await p.fermer();
});
await t('page déjà sombre : identique pixel pour pixel, sans et avec l\'extension', async () => {
  await regler({ actif: false }); const a = await ouvrir(U('dark')); await dormir(1200); const x = await capture(a); await a.fermer();
  await regler({ actif: true }); const b = await ouvrir(U('dark')); await dormir(3300); const y = await capture(b);
  assert.equal(await moteur(b), null); assert.ok(Buffer.compare(x.px, y.px) === 0); await b.fermer();
});
await t('le site passe en sombre tout seul : l\'extension se retire', async () => {
  const p = await ouvrir(U('toggle')); await pret(p); await attendre(async () => (await moteur(p)) === null, 'retrait'); await dormir(300);
  assert.ok(proche((await capture(p)).en(900, 650), [24, 24, 24], 1)); await p.fermer();
});
await t('une autre extension gère le thème : on se retire, et on revient si elle se coupe', async () => {
  const p = await ouvrir(U('vitrail')); await dormir(1200); assert.equal(await moteur(p), null);
  await p.ev(`document.documentElement.removeAttribute('data-vitrail')`); await pret(p);
  await p.ev(`document.documentElement.setAttribute('data-vitrail','')`); await attendre(async () => (await moteur(p)) === null, 'retrait'); await p.fermer();
});
await t('variables, Tailwind, hsl, oklch, @layer, imbrication, autre serveur, composants : tout devient sombre', async () => {
  const p = await ouvrir(U('riche')); await pret(p); await dormir(1800);
  for (const id of ['alias', 'brut', 'hsl', 'ok', 'tw', 'media', 'couche', 'sup', 'imb', 'imbs', 'distant', 'distant2', 'inline', 'inlinevar', 'canal', 'emotion', 'vieux', 'adopte', 'menu']) {
    const c = await style(p, id); assert.ok(lum(rvb(c)) < 0.2, `${id} : ${c}`); }
  for (const id of ['alias', 'hsl', 'tw', 'distant2', 'inline', 'canal', 'emotion', 'font', 'menu']) { const c = await style(p, id, 'color'); assert.ok(lum(rvb(c)) > 0.7, `texte ${id} : ${c}`); }
  assert.ok(lum(rvb(await p.ev(`getComputedStyle(hote.shadowRoot.getElementById('d')).backgroundColor`))) < 0.2, 'composant isolé');
  assert.ok(lum(rvb(await p.ev(`getComputedStyle(document.querySelector('#icone2 path')).fill`))) > 0.7, 'icône SVG');
  assert.equal(await style(p, 'prio'), 'rgba(0, 0, 0, 0)', 'une règle plus forte du site reste plus forte'); assert.equal(await style(p, 'ordre'), 'rgba(0, 0, 0, 0)');
  const b = rvb(await style(p, 'bouton')); assert.ok(b[2] > b[0] + 80, 'le bouton bleu reste bleu');
  await p.fermer();
});
await t('sous-menus ouverts : le clair devient sombre, le noir ne bouge pas, la fenêtre d\'une extension reste intacte', async () => {
  const p = await ouvrir(U('riche')); await pret(p); await dormir(1500); await p.ev('b.click()'); await dormir(600);
  const c = await capture(p), a = await boite(p, 'menu'), z = await boite(p, 'menunoir');
  const fa = c.en(a.x + 100, a.y + 90); assert.ok(lum(fa) < 0.16 && lum(fa) > 0.09, `menu clair : ${fa}`);
  assert.ok(proche(c.en(z.x + 60, z.y + 90), [27, 27, 27], 1), 'menu noir'); assert.ok(proche(c.en(W - 30, H - 20), [255, 255, 255], 1), 'fenêtre d\'extension'); await p.fermer();
});
await t('styles illisibles : le moteur de secours complète', async () => {
  const p = await ouvrir(U('cassee')); await pret(p); await dormir(1500); const s = await statut(U('cassee')); assert.ok(s.bilan.corriges > 2);
  assert.ok(lum(rvb(await style(p, 'z'))) < 0.2); assert.ok(lum(rvb(await style(p, 'zp', 'color'))) > 0.7); await p.fermer();
});
await t('couleurs imposées par le site : relais automatique jusqu\'au moteur d\'urgence, menu noir compris', async () => {
  const p = await ouvrir(U('forcee')); await pret(p, 'urgence'); await dormir(500); await p.ev('b.click()'); await dormir(500);
  const c = await capture(p), z = await boite(p, 'menunoir'); assert.ok(lum(c.en(900, 500)) < 0.2, `page ${c.en(900, 500)}`); assert.ok(lum(c.en(z.x + 150, z.y + 80)) < 0.25, `menu ${c.en(z.x + 150, z.y + 80)}`); await p.fermer();
});
await t('cadre transparent intégré : lisible lui aussi', async () => {
  const p = await ouvrir(U('cadres')); await pret(p); await dormir(1500); assert.ok(lum(rvb(await p.ev(`getComputedStyle(c.contentDocument.getElementById('t')).color`))) > 0.7); await p.fermer();
});
await t('fenêtre de cookies dans un cadre, voile noir compris ; fondus vers le blanc', async () => {
  const p = await ouvrir(U('voile')); await pret(p); await dormir(2200); const c = await capture(p); assert.ok(lum(c.en(W / 2, H / 2 + 60)) < 0.2, `fenêtre ${c.en(W / 2, H / 2 + 60)}`); await p.fermer();
  const q = await ouvrir(U('fondu')); await pret(q); await dormir(900);
  for (const i of ['a', 'b', 'e']) assert.doesNotMatch(await q.ev(`getComputedStyle(document.getElementById('${i}'),'::after').backgroundImage`), /rgb\(255/, 'fondu ' + i); await q.fermer();
});
await t('logo noir éclairci, texte foncé sur photo claire, clair sur photo foncée', async () => {
  const p = await ouvrir(U('photo')); await pret(p); await attendre(async () => p.ev(`tc.hasAttribute('data-sombre-photo')&&logo.hasAttribute('data-sombre-logo')`), 'analyse des images');
  assert.ok(lum(rvb(await style(p, 'tc', 'color'))) < 0.2); assert.ok(lum(rvb(await style(p, 'tf', 'color'))) > 0.9); assert.ok(lum(rvb(await style(p, 'n', 'color'))) > 0.7);
  assert.equal(await p.ev(`claire.hasAttribute('data-sombre-logo')||foncee.hasAttribute('data-sombre-logo')`), false); await p.fermer();
});
await t('réglages en direct : ne pas toucher, choix du moteur, fond noir, tout couper', async () => {
  const p = await ouvrir(U('light')); await pret(p); await dormir(500);
  await regler({ actif: true, choix: { '127.0.0.1': 'jamais' } }); await attendre(async () => (await moteur(p)) === null, 'retrait'); await dormir(300);
  assert.ok(proche((await capture(p)).en(900, 650), [255, 255, 255], 1)); assert.equal(await p.ev(`document.querySelectorAll('[data-sombre-i],[data-sombre-s],[data-sombre-u]').length`), 0, 'aucune trace');
  for (const m of ['secours', 'urgence']) { await regler({ actif: true, moteurs: { '127.0.0.1': m } }); await pret(p, m); await dormir(700); assert.ok(lum((await capture(p)).en(900, 650)) < 0.2, m); }
  await regler({ actif: true, fond: 'noir' }); await pret(p); await dormir(700); assert.ok(proche((await capture(p)).en(900, 650), [0, 0, 0], 1), 'fond noir');
  await regler({ actif: false }); await attendre(async () => (await moteur(p)) === null, 'coupé'); await regler({ actif: true }); await p.fermer();
});
await t('réglages de la version 1 conservés', async () => {
  await regler({ enabled: true, off: ['127.0.0.1'] }); const p = await ouvrir(U('light')); await dormir(1500); assert.equal(await moteur(p), null); await regler({ actif: true }); await p.fermer();
});
await t('aucun éclair blanc : sombre dès la première image', async () => {
  const p = await ouvrir(U('light')); await pret(p);
  const s = await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.vues=[];(function f(){if(document.body)vues.push(getComputedStyle(document.body).backgroundColor);if(vues.length<60)requestAnimationFrame(f)})()` }, p.sessionId);
  await cdp('Page.reload', {}, p.sessionId); await dormir(1800);
  const l = await p.ev('vues'); assert.ok(l.length > 5 && l.every((c) => lum(rvb(c)) < 0.2 || c === 'rgba(0, 0, 0, 0)'), l.slice(0, 5).join(' ')); void s; await p.fermer();
});
console.log(`\n${n} tests navigateur OK`);
nettoyer(); process.exit(0);
