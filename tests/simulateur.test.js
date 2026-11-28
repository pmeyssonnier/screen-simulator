'use strict';
/* La page du simulateur : cadres aux bonnes dimensions, rotation, filtres, mémoire dans l'adresse. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { chromium } = require('playwright');
const { servir } = require('../banc/servir.js');

test('simulateur interactif', async () => {
  const serveur = await servir(path.join(__dirname, '..'), 0);
  const base = 'http://localhost:' + serveur.address().port;
  const exe = process.env.CHROMIUM_PATH;
  let nav;
  try {
    nav = await chromium.launch(exe ? { executablePath: exe } : {});
    const p = await nav.newPage({ viewport: { width: 1440, height: 900 } });
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });

    await p.goto(base + '/index.html#url=' + encodeURIComponent(base + '/tests/fixtures/propre.html') + '&a=iphone-15,pc-1366x768,500x700');
    await p.waitForSelector('.appareil iframe');
    assert.strictEqual(await p.locator('.appareil').count(), 3, 'trois cadres : deux du catalogue + une taille libre');

    const dims = () => p.evaluate(() => [...document.querySelectorAll('.appareil iframe')].map((f) => f.style.width + ' ' + f.style.height));
    assert.deepStrictEqual(await dims(), ['393px 852px', '1366px 768px', '500px 700px']);

    // La page testée voit bien la largeur de l'appareil (c'est ce qui déclenche ses media queries).
    const cadre = p.frames().find((f) => f.url().endsWith('propre.html'));
    assert.strictEqual(await cadre.evaluate(() => window.innerWidth), 393);
    assert.strictEqual(await cadre.locator('h1').textContent(), 'Page propre');

    // Paysage : seul le GSM pivote ; un PC et une taille libre gardent leur sens.
    await p.click('#b-paysage');
    assert.deepStrictEqual(await dims(), ['852px 393px', '1366px 768px', '500px 700px']);
    assert.ok((await p.evaluate(() => location.hash)).includes('sens=paysage'), 'orientation mémorisée dans l\'adresse');

    // Barres du navigateur : hauteur réduite en portrait.
    await p.click('#b-portrait');
    await p.check('#nav');
    assert.deepStrictEqual((await dims())[0], '393px 659px');

    // Filtres du volet.
    await p.fill('#q', 'pixel');
    assert.ok(await p.locator('#liste label').count() >= 5);
    assert.ok((await p.locator('#liste label .nom').allTextContents()).every((t) => /pixel/i.test(t)));
    await p.fill('#q', '');
    await p.selectOption('#os', 'ios');
    await p.click('.puces [data-type=gsm]');
    assert.ok((await p.locator('#liste label .nom').allTextContents()).every((t) => /iPad/.test(t)), 'iOS sans les GSM = les iPad');

    // Retirer un appareil ; adresse sans schéma complétée.
    await p.click('.appareil .fermer >> nth=0');
    assert.strictEqual(await p.locator('.appareil').count(), 2);
    assert.strictEqual(await p.evaluate(() => window.Simulateur.normaliser('exemple.be/x')), 'https://exemple.be/x');
    assert.strictEqual(await p.evaluate(() => window.Simulateur.normaliser('localhost:8080')), 'http://localhost:8080');
    assert.strictEqual(await p.evaluate(() => window.Simulateur.normaliser('javascript://x')), '');
    assert.strictEqual(await p.evaluate(() => window.Simulateur.normaliser('C:\\Users\\moi\\site\\index.html')), 'file:///C:/Users/moi/site/index.html');
    assert.strictEqual(await p.evaluate(() => window.Simulateur.normaliser('/home/moi/page.html')), 'file:///home/moi/page.html');

    assert.deepStrictEqual(erreurs, [], 'aucune erreur console (CSP comprise)');
  } finally {
    if (nav) await nav.close();
    serveur.close();
  }
});

test('relais : retire X-Frame-Options, le site s\'affiche alors dans un cadre', async () => {
  const http = require('http');
  const { relayer } = require('../banc/servir.js');
  // Un « site en ligne » qui interdit le cadre, comme le fait un hébergeur.
  const site = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'SAMEORIGIN' });
    r.end('<!doctype html><meta name="viewport" content="width=device-width"><h1>Site protégé</h1>');
  });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  const relais = await relayer('http://127.0.0.1:' + site.address().port, 0);
  const simu = await servir(path.join(__dirname, '..'), 0);
  const exe = process.env.CHROMIUM_PATH;
  let nav;
  try {
    nav = await chromium.launch(exe ? { executablePath: exe } : {});
    const rep = await fetch('http://127.0.0.1:' + relais.address().port + '/');
    assert.strictEqual(rep.headers.get('x-frame-options'), null);
    const p = await nav.newPage();
    const voir = async (cible) => {
      await p.goto('http://localhost:' + simu.address().port + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15');
      await p.reload();
      await p.waitForTimeout(500);
      try { return await p.frames()[1].locator('h1').textContent({ timeout: 1500 }); } catch (e) { return null; }
    };
    // Le navigateur peut afficher sa propre page d'erreur avec un h1.
    assert.notStrictEqual(await voir('http://127.0.0.1:' + site.address().port + '/'), 'Site protégé', 'en direct : contenu du site refusé');
    assert.strictEqual(await voir('http://localhost:' + relais.address().port + '/'), 'Site protégé', 'par le relais : affiché');
    assert.strictEqual(await p.locator('#aide-cadre').isVisible(), true, 'le rappel « cadres vides » est visible');
  } finally {
    if (nav) await nav.close(); site.close(); relais.close(); simu.close();
  }
});

test('page de mesure : affiche écran, fenêtre et densité de l\'appareil', async () => {
  const serveur = await servir(path.join(__dirname, '..'), 0);
  const exe = process.env.CHROMIUM_PATH;
  let nav;
  try {
    nav = await chromium.launch(exe ? { executablePath: exe } : {});
    const p = await nav.newPage({ viewport: { width: 412, height: 780 }, screen: { width: 412, height: 891 }, deviceScaleFactor: 3.5, isMobile: true, hasTouch: true });
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
    await p.goto('http://localhost:' + serveur.address().port + '/mesure.html');
    const texte = await p.locator('#valeurs').innerText();
    assert.match(texte, /412 × 891/);
    assert.match(texte, /412 × 780/);
    assert.match(texte, /3,5/);
    assert.match(texte, /1442 × 3119|1442 × 3118/);
    assert.match(await p.locator('#ligne').textContent(), /type: 'gsm'.*w: 412, h: 891, dpr: 3\.5, hNav: 780/);
    assert.deepStrictEqual(erreurs, []);
  } finally { if (nav) await nav.close(); serveur.close(); }
});
