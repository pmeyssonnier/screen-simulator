#!/usr/bin/env node
/* Petit serveur statique local, sans dépendance : sert un dossier sur http://localhost.
   Utile pour tester une copie locale d'un site qui interdit l'affichage en iframe une fois
   en ligne (les en-têtes X-Frame-Options sont posés par l'hébergeur, pas par les fichiers).

   node banc/servir.js [dossier] [port]        (défaut : dossier courant, port 8080)
   node banc/servir.js https://site [port]     relais d'un site en ligne (voir relayer)
   … --reseau                                  ouvre aussi l'accès aux appareils du réseau local */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.pdf': 'application/pdf', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };

function servir(dossier, port, hote) {
  const racine = path.resolve(dossier);
  const serveur = http.createServer((req, res) => {
    let rel;
    try { rel = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
    // Octet nul : fs lèverait une exception hors de tout try et arrêterait le serveur.
    if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
    // Fichiers et dossiers cachés (.git, .env…) : jamais servis, surtout avec --reseau.
    if (rel.split(/[\\/]/).some((p) => p.startsWith('.') && p !== '.' && p !== '..' && p !== '.well-known')) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Introuvable');
    }
    let fichier = path.join(racine, rel);
    // Jamais en dehors du dossier servi.
    if (fichier !== racine && !fichier.startsWith(racine + path.sep)) { res.writeHead(403); return res.end(); }
    fs.stat(fichier, (err, st) => {
      if (!err && st.isDirectory()) fichier = path.join(fichier, 'index.html');
      // Un lien symbolique du dossier servi ne doit pas mener hors de celui-ci : on compare
      // les chemins réels (la racine elle-même peut être atteinte par un lien).
      let reel, racineReelle;
      try { reel = fs.realpathSync(fichier); racineReelle = fs.realpathSync(racine); }
      catch (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Introuvable'); }
      if (reel !== racineReelle && !reel.startsWith(racineReelle + path.sep)) { res.writeHead(403); return res.end(); }
      fs.readFile(reel, (e, donnees) => {
        if (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Introuvable'); }
        res.writeHead(200, { 'content-type': TYPES[path.extname(fichier).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
        res.end(donnees);
      });
    });
  });
  return new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, hote || '127.0.0.1', () => ok(serveur)); });
}

/* Mode relais : re-sert un site distant sur localhost en retirant les en-têtes qui
   interdisent son affichage en cadre (X-Frame-Options, frame-ancestors). Lecture seule
   (GET / HEAD), pensé pour des sites statiques. Chaque réponse est bornée en durée et en
   taille : un site lent ou une ressource énorme ne doit ni bloquer ni saturer le relais. */
const LIMITES_RELAIS = { delai: 30000, tailleMax: 20 * 1024 * 1024 };

function relayer(origine, port, hote, limites) {
  const { delai, tailleMax } = { ...LIMITES_RELAIS, ...limites };
  const trop = () => Object.assign(new Error('réponse de plus de ' + Math.round(tailleMax / 1048576 * 10) / 10 + ' Mo'), { relais: true });
  const base = new URL(origine);
  const INTERDITS = ['x-frame-options', 'content-security-policy', 'content-security-policy-report-only',
    'content-encoding', 'content-length', 'transfer-encoding', 'connection', 'strict-transport-security', 'set-cookie'];
  const serveur = http.createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    try {
      // Garder le chemin dans l'adresse locale pour les ressources relatives du HTML.
      if (req.url === '/' && (base.pathname !== '/' || base.search)) {
        res.writeHead(302, { location: base.pathname + base.search + base.hash, 'cache-control': 'no-store' });
        return res.end();
      }
      const demandee = new URL(req.url, base);
      if (demandee.origin !== base.origin) { res.writeHead(400); return res.end(); }
      const rep = await fetch(demandee, { method: req.method, redirect: 'manual', signal: AbortSignal.timeout(delai), headers: { 'user-agent': req.headers['user-agent'] || '', accept: req.headers.accept || '*/*' } });
      const entetes = {};
      rep.headers.forEach((v, k) => { if (!INTERDITS.includes(k)) entetes[k] = v; });
      // Une redirection vers le site d'origine doit rester dans le relais.
      if (entetes.location) {
        const cible = new URL(entetes.location, demandee);
        if (cible.origin === base.origin) entetes.location = cible.pathname + cible.search + cible.hash;
      }
      entetes['cache-control'] = 'no-store';
      let corps;
      if (req.method !== 'HEAD' && rep.body) {
        if (Number(rep.headers.get('content-length')) > tailleMax) { await rep.body.cancel(); throw trop(); }
        // Lecture par morceaux : la taille annoncée peut manquer (ou être celle du contenu compressé).
        const morceaux = [];
        let total = 0;
        const lecteur = rep.body.getReader();
        for (let m = await lecteur.read(); !m.done; m = await lecteur.read()) {
          total += m.value.length;
          if (total > tailleMax) { await lecteur.cancel(); throw trop(); }
          morceaux.push(m.value);
        }
        corps = Buffer.concat(morceaux);
      }
      res.writeHead(rep.status, entetes);
      res.end(corps);
    } catch (e) {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      const cause = e.relais ? e.message : e.name === 'TimeoutError' ? 'pas de réponse complète en ' + delai / 1000 + ' s' : 'site injoignable (' + (e.cause && e.cause.code || e.message) + ')';
      res.end('Relais : ' + cause);
    }
  });
  return new Promise((ok, ko) => { serveur.once('error', ko); serveur.listen(port, hote || '127.0.0.1', () => ok(serveur)); });
}

module.exports = { servir, relayer };

if (require.main === module) {
  const args = process.argv.slice(2);
  // --reseau : accessible aux autres appareils du réseau local (un GSM en Wi-Fi), pas seulement à ce PC.
  const reseau = args.includes('--reseau');
  const [cible = '.', portTexte] = args.filter((a) => a !== '--reseau');
  const port = Number(portTexte) || 8080;
  const distant = /^https?:\/\//i.test(cible);
  const hote = reseau ? '0.0.0.0' : '127.0.0.1';
  (distant ? relayer(cible, port, hote) : servir(cible, port, hote)).then(
    (s) => {
      const p = s.address().port;
      console.log((distant ? 'Site ' + cible + ' relayé' : 'Dossier ' + path.resolve(cible) + ' servi') + ' sur http://localhost:' + p + '  (Ctrl+C pour arrêter)');
      if (reseau) {
        const ips = Object.values(require('os').networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
        console.log('Depuis un autre appareil du même réseau : ' + (ips.length ? ips.map((ip) => 'http://' + ip + ':' + p).join('  ou  ') : '(aucune adresse réseau trouvée)'));
      }
    },
    (e) => { console.error('Erreur : ' + e.message); process.exitCode = 1; });
}
