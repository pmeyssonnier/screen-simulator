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

test('un lien symbolique qui sort du dossier servi est refusé', async t => {
  const fs = require('node:fs');
  const os = require('node:os');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'servir-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.mkdirSync(path.join(tmp, 'site', 'sous'), { recursive: true });
  fs.mkdirSync(path.join(tmp, 'dehors'));
  fs.writeFileSync(path.join(tmp, 'site', 'page.html'), 'dedans');
  fs.writeFileSync(path.join(tmp, 'dehors', 'secret.txt'), 'secret');
  try {
    fs.symlinkSync(path.join(tmp, 'dehors', 'secret.txt'), path.join(tmp, 'site', 'fuite.txt'));
    fs.symlinkSync(path.join(tmp, 'dehors'), path.join(tmp, 'site', 'dossier'));
    fs.symlinkSync(path.join(tmp, 'site', 'page.html'), path.join(tmp, 'site', 'sous', 'interne.html'));
    fs.symlinkSync(path.join(tmp, 'site'), path.join(tmp, 'alias'));
  } catch (e) { return t.skip('liens symboliques indisponibles : ' + e.code); }
  const server = await servir(path.join(tmp, 'alias'), 0);
  t.after(() => new Promise(ok => server.close(ok)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const voir = async chemin => { const r = await fetch(base + chemin); return [r.status, r.status === 200 ? await r.text() : '']; };
  assert.deepEqual(await voir('/fuite.txt'), [403, '']);
  assert.deepEqual(await voir('/dossier/secret.txt'), [403, '']);
  assert.deepEqual(await voir('/sous/interne.html'), [200, 'dedans'], 'un lien qui reste dans le dossier est servi');
  assert.deepEqual(await voir('/page.html'), [200, 'dedans'], 'la racine peut elle-même être un lien');
});

test('le relais borne la taille et la durée des réponses', async t => {
  const site = http.createServer((req, res) => {
    if (req.url === '/gros') return res.end(Buffer.alloc(5000, 97));
    if (req.url === '/flux') { res.writeHead(200); res.write(Buffer.alloc(3000, 97)); return setTimeout(() => res.end(Buffer.alloc(3000, 97)), 20); }
    if (req.url === '/lent') return setTimeout(() => res.end('tard'), 1500);
    res.end('petit');
  });
  await new Promise(ok => site.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(ok => { site.closeAllConnections(); site.close(ok); }));
  const relais = await relayer('http://127.0.0.1:' + site.address().port, 0, undefined, { delai: 300, tailleMax: 4000 });
  t.after(() => new Promise(ok => relais.close(ok)));
  const base = 'http://127.0.0.1:' + relais.address().port;
  const voir = async chemin => { const r = await fetch(base + chemin); return [r.status, await r.text()]; };
  assert.deepEqual(await voir('/'), [200, 'petit']);
  assert.equal((await voir('/gros'))[0], 502, 'taille annoncée trop grande');
  assert.equal((await voir('/flux'))[0], 502, 'taille non annoncée, dépassée en cours de lecture');
  const lent = await voir('/lent');
  assert.equal(lent[0], 502);
  assert.match(lent[1], /pas de réponse complète/);
  assert.deepEqual(await voir('/'), [200, 'petit'], 'le relais répond toujours');
});

test('le châssis épouse l\'écran, même quand la légende est plus large que lui', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-17-pro-max,pc-1366x768&zoom=0.25');
  await page.locator('.appareil iframe').first().waitFor();
  const cadres = await page.evaluate(() => [...document.querySelectorAll('.appareil')].map(f => {
    const style = getComputedStyle(f.querySelector('.chassis'));
    return {
      legende: f.querySelector('figcaption').getBoundingClientRect().width,
      chassis: f.querySelector('.chassis').getBoundingClientRect().width,
      attendu: f.querySelector('.ecran').getBoundingClientRect().width + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight),
    };
  }));
  assert.equal(cadres.length, 2);
  assert.ok(cadres[0].legende > cadres[0].attendu, 'cas visé : légende plus large que le châssis');
  for (const c of cadres) assert.ok(Math.abs(c.chassis - c.attendu) < 1, 'pas de bande grise : ' + JSON.stringify(c));
});

test('« Recharger » recharge vraiment le document, même avec un #fragment dans l\'adresse', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible + '#section') + '&a=iphone-15');
  await page.frameLocator('iframe').locator('input').fill('Saisie à effacer');
  await page.click('#b-recharger');
  await page.frameLocator('iframe').getByRole('heading', { name: 'Page propre', exact: true }).waitFor();
  assert.equal(await page.frameLocator('iframe').locator('input').inputValue(), '');
  assert.equal(await page.locator('.appareil iframe').count(), 1);
});

test('un ancien réglage « relais » mémorisé ou partagé est ignoré', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html');
  await page.evaluate(u => localStorage.setItem('simulateur-ecrans', JSON.stringify({ url: u, sel: ['iphone-15'], relais: true, relaisAdresse: 'http://localhost:8081' })), cible);
  await page.goto(base + '/index.html');
  await page.reload();
  assert.equal(await page.locator('.appareil iframe').getAttribute('src'), cible, 'le cadre charge l\'adresse saisie, pas celle d\'un relais');
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15&relais=1&relaisAdresse=' + encodeURIComponent('http://localhost:8081'));
  await page.reload();
  assert.equal(await page.locator('.appareil iframe').getAttribute('src'), cible);
  assert.equal(await page.locator('#relais').count(), 0);
});

test('le rappel « cadres vides » peut être masqué définitivement', async t => {
  const { page, base, cible } = await simulateur(t);
  const adresse = base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15';
  await page.goto(adresse);
  await page.locator('.appareil iframe').waitFor();
  assert.equal(await page.locator('#aide-cadre').isVisible(), true);
  await page.click('#b-masquer-aide');
  assert.equal(await page.locator('#aide-cadre').isVisible(), false);
  // Le choix est une préférence locale : il survit au rechargement et à un lien partagé…
  await page.goto(base + '/mesure.html');
  await page.goto(adresse);
  await page.locator('.appareil iframe').waitFor();
  assert.equal(await page.locator('#aide-cadre').isVisible(), false);
  // … et n'est pas inscrit dans le lien.
  assert.ok(!(await page.evaluate(() => location.hash)).includes('aide'));
});

test('le zoom ajusté tient compte des bandeaux affichés au-dessus de la scène', async t => {
  const { page, base, cible } = await simulateur(t);
  await page.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15');
  await page.locator('.appareil iframe').waitFor();
  assert.equal(await page.locator('#aide-cadre').isVisible(), true);
  const bas = await page.evaluate(() => ({
    chassis: document.querySelector('.chassis').getBoundingClientRect().bottom,
    scene: document.getElementById('scene').getBoundingClientRect().bottom
  }));
  assert.ok(bas.chassis <= bas.scene, 'l\'appareil déborde de la scène : ' + bas.chassis + ' > ' + bas.scene);
});
