// cadence-databases — AGPL-3.0-or-later — /confidentialite
import { t, getLang } from '../i18n.js';
import { html } from '../util.js';

const FR = html`
  <p>cadence-databases fonctionne <strong>entièrement dans votre navigateur</strong>. Il n’y a ni compte, ni adresse e-mail, ni mot de passe, ni serveur qui stocke vos données.</p>
  <h2>Ce qui est stocké, et où</h2>
  <ul>
    <li>Votre base (tunes, settings, commentaires, recordings, types) est enregistrée dans le stockage local du navigateur (IndexedDB) de cet appareil.</li>
    <li>Un identifiant aléatoire (UUID) est généré à la première visite pour distinguer votre base. Il n’est jamais transmis.</li>
    <li>Le pseudo que vous choisissez n’apparaît que sur vos pages et dans vos propres exports (champ « username »).</li>
    <li>La langue et le thème sont mémorisés dans le stockage local. Aucun cookie n’est utilisé.</li>
  </ul>
  <h2>Ce qui sort de votre appareil</h2>
  <ul>
    <li>Vos données ne sortent que si vous le demandez : téléchargement d’un export ou d’une sauvegarde, ou import d’une tracklist.</li>
    <li>La <strong>Base La Bède</strong> est une base publiée sur GitHub (dépôt la-bede/cadence-databases-data, licence ODbL), que tout le monde peut afficher en lecture seule. L’afficher la télécharge depuis GitHub Pages ; rien de votre base n’est envoyé.</li>
    <li>Seul son mainteneur la publie, avec un jeton GitHub qui reste dans son navigateur. Une publication ne contient ni l’identifiant aléatoire, ni les jetons, ni les réglages personnels.</li>
    <li>Lors d’un import de tracklist, l’adresse de l’album est envoyée au service concerné (Bandcamp, Discogs, Deezer, Spotify ou violoneux.fr). Votre jeton Discogs et votre Client ID Spotify restent dans ce navigateur.</li>
    <li>La lecture audio télécharge les sons d’instruments (soundfonts) depuis le dépôt public d’abcjs.</li>
  </ul>
  <h2>Vos droits</h2>
  <p>Vous gardez la maîtrise totale de vos données : exportez-les à tout moment (page Exporter), ou effacez-les en supprimant les données du site dans les réglages de votre navigateur. Pensez à faire des sauvegardes régulières : effacer les données du navigateur efface aussi votre base.</p>
  <p>Code source sous licence AGPL-3.0.</p>`;

const EN = html`
  <p>cadence-databases runs <strong>entirely in your browser</strong>. There is no account, e-mail address, password, or server storing your data.</p>
  <h2>What is stored, and where</h2>
  <ul>
    <li>Your database (tunes, settings, comments, recordings, types) is saved in this device’s browser storage (IndexedDB).</li>
    <li>A random identifier (UUID) is generated on your first visit to tell your database apart. It is never sent anywhere.</li>
    <li>The username you choose only appears on your own pages and in your own exports (“username” field).</li>
    <li>Language and theme are kept in local storage. No cookies are used.</li>
  </ul>
  <h2>What leaves your device</h2>
  <ul>
    <li>Your data only leaves if you ask: downloading an export or a backup, or importing a tracklist.</li>
    <li><strong>Base La Bède</strong> is a base published on GitHub (la-bede/cadence-databases-data repository, ODbL licence) that anyone can display, read-only. Displaying it downloads it from GitHub Pages; nothing of your base is sent.</li>
    <li>Only its maintainer publishes it, with a GitHub token that stays in their browser. A publication contains neither the random identifier, nor tokens, nor personal settings.</li>
    <li>When importing a tracklist, the album address is sent to the service concerned (Bandcamp, Discogs, Deezer, Spotify or violoneux.fr). Your Discogs token and Spotify Client ID stay in this browser.</li>
    <li>Audio playback downloads instrument sounds (soundfonts) from abcjs’s public repository.</li>
  </ul>
  <h2>Your rights</h2>
  <p>You stay in full control of your data: export it at any time (Export page), or erase it by clearing the site’s data in your browser settings. Make regular backups: clearing browser data also erases your database.</p>
  <p>Source code under the AGPL-3.0 licence.</p>`;

export default function privacy(main, params, { setTitle }) {
  setTitle(t('privacy.title'));
  main.innerHTML = html`<div class="prose"><h1>${t('privacy.title')}</h1>${getLang() === 'en' ? EN : FR}</div>`.toString();
}
