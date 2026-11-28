'use strict';
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'rapport/', 'rapport-*/', '.vercel/'] },
  js.configs.recommended,
  // Outils Node.js : banc, serveur, tests.
  {
    files: ['banc/**/*.js', 'tests/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: { ...globals.node } },
  },
  // Fonction sérialisée par Playwright et exécutée dans la page testée.
  { files: ['banc/controles.js'], languageOptions: { globals: { ...globals.browser } } },
  // Les tests passent des fonctions à page.evaluate : elles s'exécutent dans le navigateur.
  { files: ['tests/**/*.js'], languageOptions: { globals: { ...globals.browser, Simulateur: 'readonly' } } },
  // Pages du simulateur : scripts classiques, sans module.
  {
    files: ['js/**/*.js', 'appareils.js'],
    languageOptions: { ecmaVersion: 2020, sourceType: 'script', globals: { ...globals.browser, module: 'readonly' } },
  },
  { rules: { 'no-unused-vars': ['error', { caughtErrors: 'none' }] } },
];
