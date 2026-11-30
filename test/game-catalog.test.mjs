import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../catalog-refresh.js';

const updater = globalThis.RetroMaxCatalog;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogRaw = await readFile(resolve(ROOT, 'assets/data/game-catalog.json'));
const catalogCanonicalRaw = Buffer.from(catalogRaw.toString('utf8').replace(/\r\n/g, '\n'));
const catalog = JSON.parse(catalogRaw.toString('utf8'));
const catalogReadme = await readFile(resolve(ROOT, 'assets/data/README.md'), 'utf8');
const appSource = await readFile(resolve(ROOT, 'app.js'), 'utf8');
const htmlSource = await readFile(resolve(ROOT, 'index.html'), 'utf8');
const workerSource = await readFile(resolve(ROOT, 'sw.js'), 'utf8');
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const titlesFor = consoleName => catalog.platforms.find(platform => platform[1] === consoleName)?.[3].map(entry => Array.isArray(entry) ? entry[0] : entry) || [];

test('le catalogue couvre toutes les plateformes RétroMax', () => {
  assert.equal(catalog.platforms.length, 29);
  assert.deepEqual(new Set(catalog.platforms.map(platform => platform[0])), new Set(['Sony', 'Nintendo', 'Sega', 'Microsoft']));
});

test('des titres emblématiques sont présents sur leur plateforme', () => {
  const fixtures = [
    ['NES', 'Super Mario Bros.'],
    ['PlayStation 1', 'Final Fantasy VII'],
    ['Mega Drive', 'Sonic the Hedgehog'],
    ['Xbox', 'Fable']
  ];
  for (const [consoleName, expected] of fixtures) {
    assert.ok(titlesFor(consoleName).some(title => normalize(title) === normalize(expected)), `${expected} absent de ${consoleName}`);
  }
});

test('le compte public correspond à la somme des plateformes', () => {
  assert.equal(catalog.count, catalog.platforms.reduce((sum, platform) => sum + platform[3].length, 0));
  assert.match(catalogReadme, new RegExp(createHash('sha256').update(catalogCanonicalRaw).digest('hex'), 'i'));
});

test('la fiche utilise un combobox libre relié à la banque locale', () => {
  assert.match(htmlSource, /id="title"[^>]+role="combobox"[^>]+aria-controls="titleSuggestions"/);
  assert.match(appSource, /assets\/data\/game-catalog\.json\?v=\$\{APP_VERSION\}/);
  assert.match(appSource, /function chooseTitleSuggestion/);
  assert.doesNotMatch(htmlSource, /id="title"[^>]+list=/i);
});

test('la version 0.0.43 met en cache la banque sans supprimer les caches étrangers', () => {
  assert.match(appSource, /APP_VERSION='0\.0\.43'/);
  assert.match(workerSource, /VERSION='0\.0\.43'/);
  assert.match(workerSource, /CATALOG_URL/);
  assert.match(workerSource, /k\.startsWith\('retromax-public-v'\)/);
  assert.match(workerSource, /catalog-refresh\.js\?v=/);
});

const base = { count: 2, platforms: [
  ['Nintendo', 'Switch', 'Q1', ['Été']],
  ['Nintendo', 'Nintendo Switch 2', 'Q2', ['Ancien titre']]
] };
const fixtureStore = () => {
  let value = { updates: {}, retryAt: 0 };
  return {
    read: async () => structuredClone(value),
    write: async (_previous, next) => (value = structuredClone(next))
  };
};

test('une mise à jour reprend après panne, fusionne les titres et reste idempotente', async () => {
  const store = fixtureStore();
  let time = 1000000;
  const always = {base, store, now: () => time, pause: async () => {}};
  const calls = [];
  await assert.rejects(updater.refresh({...always, request: async qid => {
    calls.push(qid);
    if (qid === 'Q2') throw new TypeError('Hors ligne');
    return ['Ete', ['Nouveau jeu', 'New Game']];
  }}), /Hors ligne/);
  const checkpoint = await store.read();
  assert.deepEqual(checkpoint.progress.done, ['Q1']);
  assert.equal(updater.applyUpdates(base, checkpoint).count, 3);
  assert.equal(checkpoint.lastCompleted, undefined);

  assert.equal(await updater.refresh({...always, request: async qid => {
    calls.push(qid);
    return ['Une nouveauté'];
  }}), 2);
  assert.deepEqual(calls, ['Q1', 'Q2', 'Q2']);
  const reopened = updater.applyUpdates(base, await store.read());
  assert.deepEqual(reopened.platforms[1][3], ['Ancien titre', 'Une nouveauté']);
  const item = {title:'Une nouveauté', normalizedTitle:'une nouveaute', search:'une nouveaute', manufacturer:'Nintendo', console:'Nintendo Switch 2'};
  assert.deepEqual(updater.searchTitles([item], [], 'nouveaute', {
    mode:'console',manufacturer:'Nintendo',consoleName:'Nintendo Switch 2'
  }).map(match=>match.title), ['Une nouveauté']);

  await assert.rejects(updater.refresh({...always, request: async () => assert.fail('appel en période de repos')}), /Réessaie après/);
  time += 16 * 60 * 1000;
  assert.equal(await updater.refresh({...always, request: async qid =>
    qid === 'Q1' ? ['ÉTÉ', 'Nouveau jeu'] : ['Une nouveauté']
  }), 0);
  assert.equal(updater.applyUpdates(base, await store.read()).count, 4);
});

test('Wikidata incomplet, invalide ou limité ne remplace aucune référence', async () => {
  for (const value of [{}, {results:{bindings:[]}}, {results:{bindings:[{}]}}]) {
    assert.throws(() => updater.parseBindings(value), /Wikidata/);
  }
  await assert.rejects(updater.requestPlatform('Q1', undefined, async () =>
    new Response('{}', {status:206})), /partielle/);
  await assert.rejects(updater.requestPlatform('Q1', undefined, async () =>
    new Response('', {status:429,headers:{'Retry-After':'180'}})), {retryDelay:180000});
});

test('les portées sont strictes pour le catalogue et les titres personnels, et restent mémorisées', () => {
  const entries = catalog.platforms.filter(([,,qid]) =>
    ['Q19610114','Q122761124','Q5014725','Q63184502','Q13361286','Q98973368'].includes(qid)
  ).map(([manufacturer,console])=>({manufacturer,console,title:'Jeu multi',normalizedTitle:'jeu multi',search:'jeu multi'}));
  const games = [
    {manufacturer:'Nintendo',console:'Switch',title:'Jeu perso'},
    {manufacturer:'Nintendo',console:'Nintendo Switch 2',title:'Jeu multi'}
  ];
  const search = (mode,manufacturer,consoleName,query='jeu') =>
    updater.searchTitles(entries,games,query,{mode,manufacturer,consoleName});
  assert.equal(search('all','Nintendo','Nintendo Switch 2')[0].console, 'Nintendo Switch 2');
  assert.equal(search('all','Nintendo','Nintendo Switch 2')[0].owned, true);
  assert.equal(search('all','Nintendo','Nintendo Switch 2').length, 7);
  assert.equal(search('manufacturer','Nintendo','Nintendo Switch 2').length, 3);
  for (const {manufacturer,console} of entries) {
    const strict = search('console',manufacturer,console,'jeu multi');
    assert.deepEqual(strict.map(item=>item.console), [console]);
  }
  assert.deepEqual(search('console','Nintendo','Nintendo Switch 2','perso'), []);
  assert.equal(search('all','Nintendo','Nintendo Switch 2','perso')[0].owned, true);
  const settings = new Map();
  const savedStorage = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem: key => settings.get(key), setItem: (key,value) => settings.set(key,value)
  }});
  try {
    assert.equal(updater.readScope(), 'all');
    updater.saveScope('console');
    assert.equal(updater.readScope(), 'console');
  } finally {
    if (savedStorage) Object.defineProperty(globalThis,'localStorage',savedStorage);
    else delete globalThis.localStorage;
  }
});
