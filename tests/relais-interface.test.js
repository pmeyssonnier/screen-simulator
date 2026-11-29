'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const { servir, relayer } = require('../banc/servir');

async function contexte(t) {
  const site = http.createServer((req, res) => {
    res.writeHead(200, {'content-type':'text/html; charset=utf-8', 'x-frame-options':'SAMEORIGIN'});
    res.end('<!doctype html><h1>Site relayé</h1><input id="saisie"><p id="chemin">' + req.url.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>');
  });
  await new Promise(ok => site.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise(ok => site.close(ok)));
  const cible = 'http://127.0.0.1:' + site.address().port + '/dossier/page.html?version=2#section';
  const relais = await relayer(cible, 0);
  t.after(() => new Promise(ok => relais.close(ok)));
  const adresse = 'http://127.0.0.1:' + relais.address().port;
  const serveur = await servir(path.join(__dirname, '..'), 0);
  t.after(() => new Promise(ok => serveur.close(ok)));
  const base = 'http://127.0.0.1:' + serveur.address().port;
  const exe = process.env.CHROMIUM_PATH;
  const nav = await chromium.launch(exe ? {executablePath:exe} : {});
  t.after(() => nav.close());
  const p = await nav.newPage({viewport:{width:1440,height:1000}});
  const lien = base + '/index.html#' + new URLSearchParams({url:cible,a:'iphone-15',relaisAdresse:adresse});
  return {p, nav, base, cible, adresse, lien};
}

test('le mode relais affiche un site protégé, conserve son URL et recharge via le relais', async t => {
  const {p, cible, adresse, lien} = await contexte(t);
  await p.goto(lien);
  assert.equal(await p.locator('#relais-panneau').isVisible(), false);
  await p.click('#b-activer-relais');
  const frame = p.frameLocator('iframe');
  await frame.getByRole('heading', {name:'Site relayé'}).waitFor();
  assert.equal(await p.locator('#url').inputValue(), cible);
  assert.equal(await p.locator('iframe').getAttribute('src'), adresse + '/dossier/page.html?version=2#section');
  assert.equal(await frame.locator('#chemin').textContent(), '/dossier/page.html?version=2');
  await frame.locator('#saisie').fill('Conservé');
  await p.selectOption('#zoom', '0.5');
  assert.equal(await frame.locator('#saisie').inputValue(), 'Conservé');
  const recharge = p.waitForEvent('framenavigated', f => f !== p.mainFrame() && f.url().startsWith(adresse));
  await p.click('#b-recharger');
  await recharge;
  assert.equal(await frame.locator('#saisie').inputValue(), '');
  await p.fill('#url', cible.replace('/dossier/page.html?version=2', '/autre?x=3'));
  await p.locator('#form-url').evaluate(f => f.requestSubmit());
  await frame.locator('#chemin').filter({hasText:'/autre?x=3'}).waitFor();
  assert.match(await p.locator('#relais-commande').inputValue(), /\/autre\?x=3#section/);
  await p.uncheck('#relais');
  assert.equal(await p.locator('iframe').getAttribute('src'), cible.replace('/dossier/page.html?version=2', '/autre?x=3'));
  assert.equal(await p.locator('#relais-panneau').isVisible(), false);
});

test('configuration du relais partagée et validation de son adresse locale', async t => {
  const {p, nav, base, cible, adresse, lien} = await contexte(t);
  await p.goto(lien);
  await p.check('#relais');
  const autre = await nav.newPage();
  await autre.goto(p.url());
  assert.deepEqual(await autre.evaluate(() => [Simulateur.etat.relais, Simulateur.etat.relaisAdresse]), [true, adresse]);
  const originel = await p.locator('iframe').getAttribute('src');
  for (const invalide of ['https://example.com', 'http://localhost:0', 'http://localhost:8081/chemin', 'http://utilisateur@localhost:8081', 'javascript:alert(1)']) {
    await p.fill('#relais-adresse', invalide);
    await p.locator('#form-relais').evaluate(f => f.requestSubmit());
    assert.equal(await p.locator('#relais-adresse').evaluate(el => el.validity.valid), false);
    assert.equal(await p.locator('iframe').getAttribute('src'), originel);
  }
  await p.fill('#relais-adresse', adresse.replace('http://', '') + '/');
  await p.locator('#form-relais').evaluate(f => f.requestSubmit());
  assert.equal(await p.locator('#relais-adresse').inputValue(), adresse);
  assert.equal(await p.locator('#relais-adresse').evaluate(el => el.validity.valid), true);
  // Un ancien lien ne réactive pas le relais du destinataire.
  await autre.goto(base + '/index.html#url=' + encodeURIComponent(cible) + '&a=iphone-15');
  await autre.reload();
  assert.equal(await autre.locator('#relais').isChecked(), false);
  // Une configuration altérée ne peut choisir un relais distant ou un autre protocole.
  await p.goto(base + '/index.html#' + new URLSearchParams({url:cible,a:'',relais:'1',relaisAdresse:'https://example.com'}));
  await p.reload();
  assert.equal(await p.locator('#relais-adresse').inputValue(), 'http://localhost:8081');
});

test('commande PowerShell littérale, copie de secours et fichier local en mode direct', async t => {
  const {p, base, adresse} = await contexte(t);
  const cible = "https://example.test/page?nom=O'Brien&x=$(Get-Date)&y=`test";
  const erreurs = [];
  p.on('pageerror', e => erreurs.push(e.message));
  await p.goto(base + '/index.html#' + new URLSearchParams({url:cible,a:'',relais:'1',relaisAdresse:adresse}));
  const attendue = "node banc/servir.js '" + new URL(cible).href.replace(/'/g, "''") + "' " + new URL(adresse).port;
  assert.equal(await p.locator('#relais-commande').inputValue(), attendue);
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', {value:undefined, configurable:true}));
  await p.click('#relais-copier');
  assert.match(await p.locator('#relais-copie').textContent(), /Ctrl\+C/);
  assert.equal(await p.locator('#relais-commande').evaluate(el => el.selectionEnd - el.selectionStart), attendue.length);
  await p.goto(base + '/index.html#' + new URLSearchParams({url:'file:///C:/site/index.html',a:'iphone-15',relais:'1'}));
  await p.reload();
  assert.equal(await p.locator('iframe').count(), 0);
  assert.match(await p.locator('#vide').textContent(), /uniquement une adresse/);
  assert.equal(await p.locator('#relais-copier').isDisabled(), true);
  assert.deepEqual(erreurs, []);
});
