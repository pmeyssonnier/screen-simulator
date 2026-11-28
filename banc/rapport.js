/* Écrit le rapport du banc : index.html (autonome, captures à côté) + rapport.json. */
'use strict';
const fs = require('fs');
const path = require('path');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LIBELLE = { ok: 'Sans remarque', avert: 'Avertissement', echec: 'Échec' };
const TYPE = { gsm: 'GSM', tablette: 'Tablette', pc: 'PC' };

const CSS = `
:root{--fond:#f4f5f7;--carte:#fff;--texte:#1b1f24;--doux:#5c6670;--trait:#dfe3e8;--ok:#1a7f4b;--avert:#9a6200;--echec:#c0392b;--okf:#e3f4ea;--avertf:#fdf1d8;--echecf:#fbe4e1;--lien:#0b5cad}
@media (prefers-color-scheme:dark){:root{--fond:#14171a;--carte:#1e2226;--texte:#e8eaed;--doux:#9aa3ad;--trait:#343a40;--ok:#5fd08f;--avert:#f0b849;--echec:#ff8676;--okf:#17362a;--avertf:#3d3013;--echecf:#45201c;--lien:#7db7f5}}
*{box-sizing:border-box}
body{margin:0;background:var(--fond);color:var(--texte);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1280px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:17px;margin:32px 0 12px}
a{color:var(--lien)}
.meta{color:var(--doux);margin:0 0 20px;overflow-wrap:anywhere}
.bilan{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px}
.pastille{display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600;white-space:nowrap}
.ok{background:var(--okf);color:var(--ok)}.avert{background:var(--avertf);color:var(--avert)}.echec{background:var(--echecf);color:var(--echec)}
.defile{overflow-x:auto;background:var(--carte);border:1px solid var(--trait);border-radius:10px}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{text-align:left;padding:8px 12px;border-bottom:1px solid var(--trait);vertical-align:top}
th{color:var(--doux);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
tr:last-child td{border-bottom:0}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap}
.grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.fiche{background:var(--carte);border:1px solid var(--trait);border-radius:10px;padding:14px;min-width:0}
.fiche h3{font-size:15px;margin:0 0 2px}
.fiche .dim{color:var(--doux);font-size:13px;margin:0 0 10px}
.vue{display:block;background:var(--fond);border:1px solid var(--trait);border-radius:8px;padding:8px;text-align:center}
.vue img{max-width:100%;max-height:380px;border-radius:4px;vertical-align:top}
.fiche ul{margin:10px 0 0;padding-left:18px;font-size:13.5px}
.fiche li.e{color:var(--echec)}.fiche li.a{color:var(--avert)}
details{margin-top:8px;font-size:13px}
summary{cursor:pointer;color:var(--doux)}
details ul{color:var(--doux)}
code{font:12.5px ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
`;

function detail(titre, lignes) {
  if (!lignes.length) return '';
  return '<details><summary>' + esc(titre) + ' (' + lignes.length + ')</summary><ul>' +
    lignes.map((l) => '<li><code>' + esc(l) + '</code></li>').join('') + '</ul></details>';
}

function fiche(e) {
  const a = e.appareil, m = e.mesures;
  const nom = a.marque + ' ' + a.modele + (e.sens === 'paysage' ? ' — paysage' : '');
  let h = '<article class="fiche" id="' + esc(e.cle) + '"><h3>' + esc(nom) + ' <span class="pastille ' + e.etat + '">' + LIBELLE[e.etat] + '</span></h3>';
  h += '<p class="dim">' + e.largeur + ' × ' + e.hauteur + ' px CSS · densité ' + a.dpr + (a.pouces ? ' · ' + String(a.pouces).replace('.', ',') + '″' : '') + '</p>';
  if (e.capture) h += '<a class="vue" href="' + esc(e.capture) + '" target="_blank" rel="noopener"><img loading="lazy" src="' + esc(e.capture) + '" alt="Capture ' + esc(nom) + '"></a>';
  if (e.echecs.length || e.avertissements.length) {
    h += '<ul>' + e.echecs.map((t) => '<li class="e">' + esc(t) + '</li>').join('') +
      e.avertissements.map((t) => '<li class="a">' + esc(t) + '</li>').join('') + '</ul>';
  }
  if (m) {
    h += detail('Éléments qui dépassent', m.fautifs.map((f) => f.el + ' — dépasse de ' + f.depassement + ' px'));
    h += detail('Cibles tactiles trop petites', m.cibles.map((c) => c.el + ' — ' + c.l + ' × ' + c.h + ' px'));
    h += detail('Textes trop petits', m.petits.map((p) => p.el + ' — ' + p.taille + ' px'));
    h += detail('Champs sous 16 px', m.champsZoom.map((c) => c.el + ' — ' + c.taille + ' px'));
  }
  h += detail('Erreurs JavaScript / console', e.console);
  return h + '</article>';
}

function ligne(e) {
  const a = e.appareil, m = e.mesures || {};
  const v = (x) => (x === undefined ? '—' : x);
  return '<tr><td><a href="#' + esc(e.cle) + '">' + esc(a.marque + ' ' + a.modele) + '</a>' + (e.sens === 'paysage' ? ' (paysage)' : '') + '</td>' +
    '<td>' + (TYPE[a.type] || a.type) + '</td><td class="n">' + e.largeur + ' × ' + e.hauteur + '</td>' +
    '<td><span class="pastille ' + e.etat + '">' + LIBELLE[e.etat] + '</span></td>' +
    '<td class="n">' + (m.deborde === undefined ? '—' : m.deborde ? '+' + (m.largeurPage - m.largeurFenetre) + ' px' : 'non') + '</td>' +
    '<td class="n">' + v(m.ciblesTotal) + '</td><td class="n">' + v(m.petitsTotal) + '</td><td class="n">' + e.console.length + '</td></tr>';
}

function ecrireRapport(dossier, r) {
  const n = (etat) => r.essais.filter((e) => e.etat === etat).length;
  const date = r.date.toLocaleString('fr-BE', { dateStyle: 'long', timeStyle: 'short' });
  const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Rapport d\'écrans</title><style>' + CSS + '</style></head><body><main>' +
    '<h1>Rapport d\'écrans</h1><p class="meta"><a href="' + esc(r.url) + '">' + esc(r.url) + '</a> · ' + esc(date) + ' · ' + r.essais.length + ' essai(s)</p>' +
    '<div class="bilan"><span class="pastille ok">' + n('ok') + ' sans remarque</span><span class="pastille avert">' + n('avert') + ' avec avertissement</span><span class="pastille echec">' + n('echec') + ' en échec</span></div>' +
    '<h2>Synthèse</h2><div class="defile"><table><thead><tr><th>Appareil</th><th>Type</th><th>Écran</th><th>État</th><th>Débordement</th><th>Cibles &lt; ' + r.seuils.cibleConseillee + ' px</th><th>Textes &lt; ' + r.seuils.texteMinimal + ' px</th><th>Erreurs JS</th></tr></thead><tbody>' +
    r.essais.map(ligne).join('') + '</tbody></table></div>' +
    '<h2>Captures</h2><div class="grille">' + r.essais.map(fiche).join('') + '</div></main></body></html>';
  const fichier = path.join(dossier, 'index.html');
  fs.writeFileSync(fichier, html);
  fs.writeFileSync(path.join(dossier, 'rapport.json'), JSON.stringify({
    url: r.url, date: r.date.toISOString(), seuils: r.seuils,
    essais: r.essais.map((e) => ({ id: e.cle, appareil: e.appareil.marque + ' ' + e.appareil.modele, sens: e.sens, largeur: e.largeur, hauteur: e.hauteur, etat: e.etat, echecs: e.echecs, avertissements: e.avertissements, capture: e.capture || null, statut: e.statut || null, erreur: e.erreur || null, console: e.console, mesures: e.mesures || null })),
  }, null, 2));
  return fichier;
}

module.exports = { ecrireRapport };
