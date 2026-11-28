'use strict';
const test = require('node:test');
const assert = require('node:assert');
const APPAREILS = require('../appareils.js');

test('catalogue : identifiants uniques et valeurs plausibles', () => {
  const ids = new Set();
  for (const a of APPAREILS) {
    assert.ok(/^[a-z0-9-]+$/.test(a.id), 'identifiant lisible : ' + a.id);
    assert.ok(!ids.has(a.id), 'identifiant en double : ' + a.id);
    ids.add(a.id);
    assert.ok(['gsm', 'tablette', 'pc'].includes(a.type), a.id + ' : type');
    assert.ok(['ios', 'android', 'windows', 'macos'].includes(a.os), a.id + ' : os');
    assert.ok(a.w >= 300 && a.w <= 4000 && a.h >= 400 && a.h <= 4000, a.id + ' : dimensions');
    assert.ok(a.dpr >= 1 && a.dpr <= 5, a.id + ' : densité');
    // GSM et tablettes décrits en portrait, PC en paysage.
    assert.ok(a.type === 'pc' ? a.w > a.h : a.h > a.w, a.id + ' : orientation de référence');
    if (a.hNav) assert.ok(a.hNav < a.h, a.id + ' : hNav plus petit que l\'écran');
  }
});

test('catalogue : la sélection par défaut couvre GSM, tablettes et PC, iOS et Android', () => {
  const d = APPAREILS.filter((a) => a.defaut);
  for (const t of ['gsm', 'tablette', 'pc']) assert.ok(d.some((a) => a.type === t), t);
  for (const o of ['ios', 'android']) assert.ok(d.some((a) => a.os === o), o);
});

test('catalogue : appareils.js correspond à ce que produit le générateur', () => {
  const { execFileSync } = require('node:child_process');
  const path = require('node:path');
  // Échoue si Playwright a été mis à jour sans régénérer le catalogue (npm run catalogue).
  execFileSync(process.execPath, [path.join(__dirname, '..', 'banc', 'gen-catalogue.js'), '--verifier'], { stdio: 'pipe' });
});
