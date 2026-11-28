#!/usr/bin/env node
/* Petit serveur statique local, sans dépendance : sert un dossier sur http://localhost.
   Utile pour tester une copie locale d'un site qui interdit l'affichage en iframe une fois
   en ligne (les en-têtes X-Frame-Options sont posés par l'hébergeur, pas par les fichiers).

   node banc/servir.js [dossier] [port]        (défaut : dossier courant, port 8080) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };

function servir(dossier, port) {
  const racine = path.resolve(dossier);
  const serveur = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
    let fichier = path.join(racine, rel);
    // Jamais en dehors du dossier servi.
    if (fichier !== racine && !fichier.startsWith(racine + path.sep)) { res.writeHead(403); return res.end(); }
    fs.stat(fichier, (err, st) => {
      if (!err && st.isDirectory()) fichier = path.join(fichier, 'index.html');
      fs.readFile(fichier, (e, donnees) => {
        if (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Introuvable'); }
        res.writeHead(200, { 'content-type': TYPES[path.extname(fichier).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(donnees);
      });
    });
  });
  return new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, '127.0.0.1', () => ok(serveur)); });
}

module.exports = { servir };

if (require.main === module) {
  const dossier = process.argv[2] || '.';
  const port = Number(process.argv[3]) || 8080;
  servir(dossier, port).then(
    (s) => console.log('Dossier ' + path.resolve(dossier) + ' servi sur http://localhost:' + s.address().port + '  (Ctrl+C pour arrêter)'),
    (e) => { console.error('Erreur : ' + e.message); process.exitCode = 1; });
}
