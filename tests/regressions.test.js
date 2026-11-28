'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const { servir, relayer } = require('../banc/servir');
const { controlesDansLaPage } = require('../banc/controles');

async function navigateur(t) {
  const exe = process.env.CHROMIUM_PATH;
  const nav = await chromium.launch(exe ? { executablePath: exe } : {});
  t.after(() => nav.close());
  return nav;
}
async function simulateur(t) {
  const server = await servir(path.join(__dirname, '..'), 0);
  t.after(() => new Promise(ok => server.close(ok)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const nav = await navigateur(t);
  const page = await nav.newPage({ viewport: { width: 1440, height: 1000 } });
  return { nav, page, base, cible: base + '/tests/fixtures/propre.html' };
}

test('les réglages et la sélection conservent le document et les saisies des cadres existants', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15');
  const cadre = page.frameLocator('iframe');
  await cadre.locator('input').fill('Saisie à conserver');
  await cadre.locator('h1').evaluate(el => { el.textContent = 'Document conservé'; });
  let navigations = 0;
  page.on('framenavigated', f => { if (f !== page.mainFrame() && f.url() === cible) navigations++; });
  await page.selectOption('#zoom', '0.5');
  await page.click('#b-paysage');
  await page.check('#nav');
  await page.click('#b-volet');
  await page.selectOption('#zoom', 'auto');
  await page.setViewportSize({ width: 1300, height: 950 });
  await page.click('#b-volet');
  // Ajouter un appareil qui précède l'iPhone 15 dans le catalogue, puis le retirer.
  const se = page.locator('#liste label').filter({ hasText: 'iPhone SE (3rd gen)' }).locator('input');
  await se.check();
  await page.frameLocator('iframe').first().locator('h1').waitFor();
  await se.uncheck();
  await page.waitForTimeout(200);
  assert.equal(await page.frameLocator('iframe').locator('input').inputValue(), 'Saisie à conserver');
  assert.equal(await page.frameLocator('iframe').locator('h1').textContent(), 'Document conservé');
  assert.equal(navigations, 1, 'seul le nouvel appareil charge la page');
  await page.click('#b-recharger');
  await page.frameLocator('iframe').getByRole('heading', { name: 'Page propre', exact: true }).waitFor();
  assert.equal(await page.frameLocator('iframe').locator('input').inputValue(), '');
});

test('les liens partagés remplacent les préférences locales, y compris les sélections vides', async t => {
  const { page, nav, base, cible } = await simulateur(t);
  const ancien = base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15';
  await page.goto(ancien);
  await page.click('#b-paysage');
  await page.check('#nav');
  await page.selectOption('#zoom', '0.5');
  await page.click('#b-volet');
  const partage = page.url();
  const autre = await nav.newPage();
  await autre.goto(partage);
  assert.deepEqual(await autre.evaluate(() => [Simulateur.etat.paysage, Simulateur.etat.nav, Simulateur.etat.zoom, Simulateur.etat.volet]), [true, true, '0.5', false]);
  await page.goto(ancien);
  await page.reload();
  assert.deepEqual(await page.evaluate(() => [Simulateur.etat.paysage, Simulateur.etat.nav, Simulateur.etat.zoom, Simulateur.etat.volet]), [false, false, 'auto', true]);
  await page.click('#b-vider');
  await page.fill('#url', '');
  await page.locator('#form-url').evaluate(f => f.requestSubmit());
  const vide = page.url();
  // Le destinataire avait déjà choisi un appareil et une URL.
  await autre.goto(vide);
  await autre.reload();
  assert.deepEqual(await autre.evaluate(() => [Simulateur.etat.sel, Simulateur.etat.libres, Simulateur.etat.url]), [[], [], '']);
  assert.equal(await autre.locator('iframe').count(), 0);
});

test('les adresses et valeurs mémorisées invalides ne bloquent pas le simulateur', async t => {
  const { page, base, cible } = await simulateur(t);
  const erreurs = [];
  page.on('pageerror', e => erreurs.push(e.message));
  for (const url of ['not-a-url', 'javascript:alert(1)', 'https://[']) {
    await page.goto(base + '/index.html#url=' + encodeURIComponent(url) + '&a=iphone-15');
    assert.match(await page.locator('#vide').textContent(), /invalide/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('simulateur-ecrans')).url), '');
    await page.reload();
    // Le premier rendu a déjà supprimé l'adresse rejetée du lien et du stockage.
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await page.evaluate(() => Simulateur.etat.url), '');
  }
  await page.evaluate(() => {
    history.replaceState(null, '', location.pathname);
    localStorage.setItem('simulateur-ecrans', JSON.stringify({ url: {toString:null}, zoom: {toString:null}, sel: ['__proto__', 'iphone-15'], libres: [null, {w:'500', h:700}], paysage:'false' }));
  });
  await page.reload();
  assert.match(await page.locator('#vide').textContent(), /invalide/);
  assert.deepEqual(await page.evaluate(() => [Simulateur.etat.sel, Simulateur.etat.libres, Simulateur.etat.zoom, Simulateur.etat.paysage]), [['iphone-15'], [], 'auto', false]);
  await page.fill('#url', cible);
  await page.locator('#form-url').evaluate(f => f.requestSubmit());
  await page.frameLocator('iframe').locator('h1').waitFor();
  assert.equal(await page.frameLocator('iframe').locator('h1').textContent(), 'Page propre');
  assert.deepEqual(erreurs, []);
});

test('le relais conserve chemin, query, ressources relatives et redirections', async t => {
  const site = http.createServer((req, res) => {
    if (req.url === '/autre/ancien') { res.writeHead(302, { location: 'nouveau?ok=1#section' }); res.end(); }
    else if (req.url.startsWith('/dossier/page.html')) {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end('<script src="app.js"></script><h1>Page imbriquée</h1>');
    } else if (req.url === '/dossier/app.js') { res.setHeader('content-type', 'text/javascript'); res.end('window.ressourceChargee=true'); }
    else res.end(req.url);
  });
  await new Promise(ok => site.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(ok => site.close(ok)));
  const distant = 'http://127.0.0.1:' + site.address().port;
  const relay = await relayer(distant + '/dossier/page.html?version=2', 0);
  t.after(() => new Promise(ok => relay.close(ok)));
  const base = 'http://127.0.0.1:' + relay.address().port;
  assert.equal((await fetch(base, {redirect:'manual'})).headers.get('location'), '/dossier/page.html?version=2');
  assert.equal((await fetch(base+'/autre/ancien', {redirect:'manual'})).headers.get('location'), '/autre/nouveau?ok=1#section');
  const nav = await navigateur(t);
  const p = await nav.newPage();
  await p.goto(base);
  assert.equal(p.url(), base + '/dossier/page.html?version=2');
  assert.equal(await p.evaluate(() => window.ressourceChargee), true);
  assert.equal(await p.locator('h1').textContent(), 'Page imbriquée');
  assert.equal((await fetch(base+'/dossier/page.html', {method:'HEAD'})).status, 200);
});

test('les contrôles mesurent la réduction mobile et ignorent les ancêtres transparents', async t => {
  const nav = await navigateur(t);
  const p = await nav.newPage({viewport:{width:393,height:852}, isMobile:true, hasTouch:true});
  const opt = {largeur:393,tactile:true,ios:true,cibleConseillee:44,cibleMinimale:24,texteMinimal:12};
  await p.setContent('<meta name="viewport" content="width=980"><p style="font-size:16px">Texte réduit</p><button style="width:50px;height:50px;font-size:16px">OK</button>');
  const large = await p.evaluate(controlesDansLaPage, opt);
  assert.equal(large.viewportInadapte, true);
  assert.ok(large.echelleVisuelle < 0.5);
  assert.ok(large.petits.some(p => p.taille < 7));
  assert.equal(large.ciblesCritiques, 1);
  await p.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="opacity:0"><section><button style="width:18px;height:18px;padding:0;font-size:9px">X</button><input style="font-size:10px"></section></div><p style="font-size:16px">Texte visible</p>');
  const cache = await p.evaluate(controlesDansLaPage, opt);
  assert.equal(cache.viewportInadapte, false);
  assert.equal(cache.ciblesTotal, 0);
  assert.equal(cache.petitsTotal, 0);
  assert.equal(cache.champsZoomTotal, 0);
  // Un enfant peut explicitement rétablir visibility:visible : il reste contrôlé.
  await p.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="visibility:hidden"><p style="visibility:visible;font-size:9px">Visible</p></div>');
  assert.equal((await p.evaluate(controlesDansLaPage, opt)).petitsTotal, 1);
});

test('ouverture directe en fichier local et restauration des préférences sans lien partagé', async t => {
  const { pathToFileURL } = require('node:url');
  const nav = await navigateur(t);
  const p = await nav.newPage();
  const index = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  const cible = pathToFileURL(path.join(__dirname, 'fixtures', 'propre.html')).href;
  await p.goto(index + '#url=' + encodeURIComponent(cible) + '&a=iphone-15');
  await p.frameLocator('iframe').locator('h1').waitFor();
  assert.equal(await p.frameLocator('iframe').locator('h1').textContent(), 'Page propre');
  await p.click('#b-paysage');
  await p.selectOption('#zoom', '0.75');
  await p.evaluate(() => history.replaceState(null, '', location.pathname));
  await p.reload();
  assert.deepEqual(await p.evaluate(() => [Simulateur.etat.paysage, Simulateur.etat.zoom, Simulateur.etat.sel]), [true, '0.75', ['iphone-15']]);
});

test('le serveur local survit à un octet nul et ne sert pas les fichiers cachés', async t => {
  const server = await servir(path.join(__dirname, '..'), 0);
  t.after(() => new Promise(ok => server.close(ok)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const code = async chemin => (await fetch(base + chemin)).status;
  assert.equal(await code('/index.html%00'), 400);
  assert.equal(await code('/index.html'), 200, 'le serveur répond toujours');
  assert.equal(await code('/.gitignore'), 404);
  assert.equal(await code('/.git/HEAD'), 404);
  assert.equal(await code('/tests/.cache/x'), 404);
});

test('une page de même origine que le simulateur déclenche un avertissement', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15');
  await page.locator('.appareil iframe').waitFor();
  assert.equal(await page.locator('#alerte-origine').isVisible(), true);
  // Même serveur, autre nom d'hôte : origine différente, le bac à sable isole à nouveau.
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible.replace('127.0.0.1', 'localhost')) + '&a=iphone-15');
  await page.reload();
  await page.locator('.appareil iframe').waitFor();
  assert.equal(await page.locator('#alerte-origine').isVisible(), false);
});

test('« Sélection type » rétablit la sélection de la première ouverture, sans les PC', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html');
  const initiale = await page.evaluate(() => Simulateur.etat.sel.slice());
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=pc-1920x1080');
  await page.reload();
  await page.click('#b-defaut');
  assert.deepEqual(await page.evaluate(() => Simulateur.etat.sel.slice()), initiale);
  assert.equal(await page.locator('.appareil[data-type=pc]').count(), 0);
});
