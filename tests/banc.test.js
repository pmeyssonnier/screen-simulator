'use strict';
/* Le banc, de bout en bout, sur deux pages témoins : l'une truffée de défauts, l'autre propre. */
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RACINE = path.join(__dirname, '..');
const page = (nom) => 'file://' + path.join(__dirname, 'fixtures', nom);

function banc(args) {
  const sortie = fs.mkdtempSync(path.join(os.tmpdir(), 'banc-'));
  let code = 0;
  try { execFileSync(process.execPath, [path.join(RACINE, 'banc', 'simu.js'), ...args, '--sortie', sortie], { stdio: 'pipe' }); }
  catch (e) { code = e.status; }
  const rapport = JSON.parse(fs.readFileSync(path.join(sortie, 'rapport.json'), 'utf8'));
  return { code, sortie, rapport, essai: (id) => rapport.essais.find((e) => e.id === id) };
}

test('page à défauts : chaque défaut est relevé sur le bon type d\'appareil', () => {
  const r = banc([page('defauts.html'), '--appareils', 'iphone-15,galaxy-s24,pc-1920x1080', '--strict']);
  assert.strictEqual(r.code, 1, '--strict : code 1 dès qu\'un appareil est en échec');

  const iphone = r.essai('iphone-15');
  assert.strictEqual(iphone.etat, 'echec');
  assert.ok(iphone.mesures.deborde, 'débordement vu sur GSM');
  assert.ok(iphone.mesures.fautifs.some((f) => f.el.startsWith('div#tableau')), 'élément fautif nommé');
  assert.strictEqual(iphone.mesures.petitsTotal, 1, 'un texte sous 12 px');
  assert.strictEqual(iphone.mesures.champsZoomTotal, 1, 'champ sous 16 px signalé sur iOS');
  assert.ok(iphone.mesures.cibles.some((c) => c.el.startsWith('button')), 'bouton de 18 px relevé');
  assert.ok(!iphone.mesures.cibles.some((c) => c.el.startsWith('a')), 'lien au fil du texte : pas une cible trop petite');

  assert.strictEqual(r.essai('galaxy-s24').mesures.champsZoomTotal, 0, 'le zoom à la saisie ne concerne pas Android');

  const pc = r.essai('pc-1920x1080');
  assert.strictEqual(pc.mesures.deborde, false, '700 px ne débordent pas d\'un écran de 1920');
  assert.strictEqual(pc.mesures.ciblesTotal, 0, 'pas de contrôle tactile sur PC');
  assert.strictEqual(pc.etat, 'avert');

  assert.ok(fs.existsSync(path.join(r.sortie, 'index.html')), 'rapport HTML écrit');
  assert.ok(fs.statSync(path.join(r.sortie, 'iphone-15.jpg')).size > 5000, 'capture écrite');
});

test('page propre : aucune remarque, en portrait comme en paysage', () => {
  const r = banc([page('propre.html'), '--appareils', 'iphone-se-3rd-gen,ipad-mini-8-3', '--les-deux', '--strict']);
  assert.strictEqual(r.code, 0);
  assert.strictEqual(r.rapport.essais.length, 4);
  assert.deepStrictEqual(r.rapport.essais.map((e) => e.etat), ['ok', 'ok', 'ok', 'ok']);
  const paysage = r.essai('iphone-se-3rd-gen-paysage');
  assert.deepStrictEqual([paysage.largeur, paysage.hauteur], [667, 375]);
});

test('page sous zoom CSS : pas de faux débordement, tailles mesurées telles qu\'affichées', () => {
  const r = banc([page('zoom.html'), '--appareils', 'galaxy-s24,pc-1366x768']);
  for (const e of r.rapport.essais) {
    assert.strictEqual(e.mesures.deborde, false, e.id + ' : html { zoom: .9 } n\'est pas un débordement');
    assert.strictEqual(e.mesures.petitsTotal, 1, e.id + ' : 13 px sous zoom 0,9 = 11,7 px affichés');
  }
  assert.strictEqual(r.essai('galaxy-s24').mesures.ciblesTotal, 0, 'bouton de 54 px × 0,9 = 48,6 px : assez grand');
});

test('taille libre et page inaccessible', () => {
  const r = banc([page('absente.html'), '--taille', '320x480']);
  assert.strictEqual(r.code, 0, 'sans --strict, le code reste 0');
  assert.strictEqual(r.rapport.essais[0].etat, 'echec');
  assert.ok(r.rapport.essais[0].erreur, 'erreur de chargement rapportée');
});

test('un viewport fixe trop large échoue en mode strict et signale le texte réduit', () => {
  const r = banc([page('viewport-large.html'), '--appareils', 'iphone-15', '--strict']);
  assert.strictEqual(r.code, 1);
  const e = r.rapport.essais[0];
  assert.strictEqual(e.etat, 'echec');
  assert.ok(e.echecs.some(message => message.startsWith('Viewport inadapté')));
  assert.ok(e.mesures.petitsTotal > 0);
});

test('éléments masqués visuellement (sr-only, lien d\'évitement) : pas des cibles tactiles', () => {
  const r = banc([page('masque.html'), '--appareils', 'iphone-15', '--strict']);
  assert.strictEqual(r.essai('iphone-15').mesures.ciblesTotal, 0);
  assert.strictEqual(r.essai('iphone-15').etat, 'ok');
  assert.strictEqual(r.code, 0);
});

test('une option sans valeur placée avant l\'adresse ne l\'avale pas', () => {
  const r = banc(['--strict', '--paysage', page('defauts.html'), '--appareils', 'iphone-15']);
  assert.strictEqual(r.code, 1, '--strict reste actif et l\'adresse est reconnue');
  assert.deepStrictEqual([r.rapport.essais[0].largeur, r.rapport.essais[0].hauteur], [852, 393]);
});

test('options inconnues, valeurs manquantes ou délai invalide : refusés avec le code 2', () => {
  const lancer = (args) => {
    try { execFileSync(process.execPath, [path.join(RACINE, 'banc', 'simu.js'), ...args], { stdio: 'pipe' }); return { code: 0, err: '' }; }
    catch (e) { return { code: e.status, err: String(e.stderr) }; }
  };
  const inconnue = lancer([page('propre.html'), '--pleinepage']);
  assert.strictEqual(inconnue.code, 2);
  assert.match(inconnue.err, /Option inconnue : --pleinepage/);
  assert.strictEqual(lancer([page('propre.html'), '--sortie']).code, 2);
  assert.strictEqual(lancer([page('propre.html'), '--attente', 'abc']).code, 2);
});

test('--attente 0 est accepté', () => {
  const r = banc([page('propre.html'), '--appareils', 'iphone-15', '--attente', '0']);
  assert.strictEqual(r.rapport.essais[0].etat, 'ok');
});
