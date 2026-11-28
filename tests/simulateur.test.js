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
  const nav = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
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

    assert.deepStrictEqual(erreurs, [], 'aucune erreur console (CSP comprise)');
  } finally {
    await nav.close();
    serveur.close();
  }
});
