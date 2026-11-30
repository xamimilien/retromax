(function attachCatalog(scope) {
  'use strict';

  const endpoint = 'https://query-next.wikidata.org/sparql';
  const scopes = ['all', 'manufacturer', 'console'];
  const preferenceKey = 'retromax-title-scope-v1';
  const titleKey = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('fr').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const titleOf = entry => Array.isArray(entry) ? entry[0] : entry;

  function readScope() {
    try {
      const value = scope.localStorage.getItem(preferenceKey);
      if (scopes.includes(value)) return value;
    } catch {}
    return 'all';
  }

  function saveScope(value) {
    if (scopes.includes(value)) {
      try { scope.localStorage.setItem(preferenceKey, value); } catch {}
    }
  }

  function matchesScope(item, mode, manufacturer, consoleName) {
    if (mode === 'manufacturer') return item.manufacturer === manufacturer;
    if (mode === 'console') return item.manufacturer === manufacturer && item.console === consoleName;
    return true;
  }

  function matchRank(item, query) {
    if (item.normalizedTitle.startsWith(query)) return 0;
    if (item.search.split(' ').some(word => word.startsWith(query))) return 1;
    return item.search.includes(query) ? 2 : -1;
  }

  function searchTitles(entries, games, query, { mode, manufacturer, consoleName }) {
    const seen = new Set();
    const matches = [];
    function consider(item, owned) {
      if (!matchesScope(item, mode, manufacturer, consoleName)) return;
      const key = `${item.normalizedTitle}|${item.manufacturer}|${item.console}`;
      if (seen.has(key)) return;
      const rank = matchRank(item, query);
      if (rank < 0) return;
      const platformRank = item.console === consoleName && item.manufacturer === manufacturer
        ? 0 : item.manufacturer === manufacturer ? 1 : 2;
      seen.add(key);
      matches.push({ ...item, owned, score: rank * 100 + platformRank * 10 + (owned ? 0 : 1) });
    }
    games.forEach((game, index) => {
      const normalizedTitle = titleKey(game.title);
      consider({ id: `local-${game.id || index}`, title: game.title, manufacturer: game.manufacturer,
        console: game.console, normalizedTitle, search: normalizedTitle }, true);
    });
    const ownedKeys = new Set(games.map(game => `${titleKey(game.title)}|${game.manufacturer}|${game.console}`));
    for (const item of entries) {
      consider(item, ownedKeys.has(`${item.normalizedTitle}|${item.manufacturer}|${item.console}`));
    }
    return matches.sort((a,b) => a.score-b.score || a.title.length-b.title.length
      || a.title.localeCompare(b.title,'fr') || a.console.localeCompare(b.console,'fr')).slice(0,8);
  }

  function mergeTitles(existing, incoming) {
    const titles = new Map(existing.map(entry => [titleKey(titleOf(entry)), entry]));
    for (const entry of incoming) {
      const key = titleKey(titleOf(entry));
      if (!key) continue;
      const current = titles.get(key);
      if (!current) titles.set(key, entry);
      else if (!Array.isArray(current) && Array.isArray(entry)) titles.set(key, [current, entry[1]]);
    }
    return [...titles.values()];
  }

  function applyUpdates(base, state) {
    if (!state || !Object.keys(state.updates).length) return base;
    const platforms = base.platforms.map(([maker, name, qid, titles]) => [
      maker, name, qid, state.updates[qid]?.length ? mergeTitles(titles, state.updates[qid]) : titles
    ]);
    return { ...base, platforms, count: platforms.reduce((sum, platform) => sum + platform[3].length, 0) };
  }

  function parseBindings(payload) {
    const bindings = payload?.results?.bindings;
    if (!Array.isArray(bindings) || !bindings.length || bindings.length > 100000) {
      throw new Error('Réponse Wikidata vide ou invalide.');
    }
    const labelsByGame = new Map();
    for (const binding of bindings) {
      const { game, label } = binding || {};
      const id = game?.value?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q\d+)$/)?.[1];
      const language = label?.['xml:lang'];
      const title = typeof label?.value === 'string' ? label.value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
      if (!id || !['en', 'fr'].includes(language) || !titleKey(title) || title.length > 1000) {
        throw new Error('Réponse Wikidata incomplète ou invalide.');
      }
      const labels = labelsByGame.get(id) || {};
      labels[language] = title;
      labelsByGame.set(id, labels);
    }
    return mergeTitles([], [...labelsByGame.values()].map(({ en, fr }) =>
      en && fr && titleKey(en) !== titleKey(fr) ? [en, fr] : en || fr));
  }

  async function requestPlatform(qid, signal, fetcher = (...args) => scope.fetch(...args)) {
    if (!/^Q\d+$/.test(qid)) throw new Error('Plateforme inconnue.');
    const query = `SELECT DISTINCT ?game ?label WHERE {
      ?game wdt:P400 wd:${qid}; wdt:P31/wdt:P279* wd:Q7889; rdfs:label ?label.
      FILTER(LANG(?label) IN ("en", "fr"))
    }`;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const timeout = setTimeout(cancel, 45000);
    try {
      const response = await fetcher(`${endpoint}?timeout=30s&query=${encodeURIComponent(query)}`, {
        mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/sparql-results+json' }, signal: controller.signal
      });
      if (!response.ok) {
        const error = new Error(`Wikidata a répondu HTTP ${response.status}.`);
        const retry = response.headers.get('Retry-After');
        const wait = /^\d+$/.test(retry || '') ? Number(retry) * 1000 : Date.parse(retry) - Date.now();
        error.retryDelay = Math.max(response.status === 429 || response.status === 503 ? 120000 : 0, wait || 0);
        throw error;
      }
      if (response.status !== 200) throw new Error('Réponse Wikidata partielle.');
      return parseBindings(await response.json());
    } catch (error) {
      if (signal?.aborted) throw new Error('Actualisation interrompue.');
      if (controller.signal.aborted) throw new Error('Délai de réponse de Wikidata dépassé.');
      if (error instanceof TypeError) throw new Error('Connexion à Wikidata indisponible.');
      if (error instanceof SyntaxError) throw new Error('Réponse Wikidata illisible.');
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
    }
  }

  async function openStore() {
    const db = await new Promise((resolve, reject) => {
      const request = scope.indexedDB.open('retromax-public-catalog', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('catalog');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const initial = { serial: 0, updates: {}, lastCompleted: null, progress: null, retryAt: 0 };
    return {
      read: () => new Promise((resolve, reject) => {
        const request = db.transaction('catalog').objectStore('catalog').get('state');
        request.onsuccess = () => resolve(request.result || initial);
        request.onerror = () => reject(request.error);
      }),
      write: (previous, next) => new Promise((resolve, reject) => {
        const transaction = db.transaction('catalog', 'readwrite');
        const store = transaction.objectStore('catalog');
        const request = store.get('state');
        let conflict = false;
        const saved = { ...next, serial: previous.serial + 1 };
        request.onsuccess = () => {
          if ((request.result?.serial || 0) !== previous.serial) {
            conflict = true;
            transaction.abort();
          } else store.put(saved, 'state');
        };
        transaction.oncomplete = () => resolve(saved);
        transaction.onabort = () => reject(conflict
          ? new Error('Le catalogue a changé dans une autre fenêtre. Réessaie.')
          : transaction.error || new Error('Stockage du catalogue indisponible.'));
      }),
      close: () => db.close()
    };
  }

  async function refresh({ base, store, signal, onProgress, request = requestPlatform,
    pause = () => new Promise(resolve => setTimeout(resolve, 1500)), now = Date.now }) {
    let state = await store.read();
    if (state.retryAt > now()) {
      throw new Error(`Réessaie après ${new Date(state.retryAt).toLocaleTimeString('fr-FR')}.`);
    }
    const platformIds = base.platforms.map(platform => platform[2]).join(',');
    const progress = state.progress?.platformIds === platformIds ? state.progress : { platformIds, done: [], added: 0 };
    let { done, added } = progress;
    const pending = base.platforms.filter(([, , qid]) => !done.includes(qid));
    for (const [, name, qid, titles] of pending) {
      if (signal?.aborted) throw new Error('Actualisation interrompue.');
      onProgress?.(state, { done: done.length, added, name });
      let incoming;
      try {
        incoming = await request(qid, signal);
      } catch (error) {
        if (!signal?.aborted) {
          state = await store.write(state, {
            ...state, progress: { platformIds, done, added }, retryAt: now() + (error.retryDelay || 0)
          });
          onProgress?.(state, { done: done.length, added });
        }
        throw error;
      }
      if (signal?.aborted) throw new Error('Actualisation interrompue.');
      const priorUpdates = state.updates[qid] || [];
      const previous = mergeTitles(titles, priorUpdates);
      const merged = mergeTitles(previous, incoming);
      added += merged.length - previous.length;
      const original = new Map(titles.map(entry => [titleKey(titleOf(entry)), entry]));
      const updates = merged.filter(entry => original.get(titleKey(titleOf(entry))) !== entry);
      done = [...done, qid];
      const complete = done.length === base.platforms.length;
      state = await store.write(state, {
        ...state, updates: { ...state.updates, [qid]: updates },
        progress: complete ? null : { platformIds, done, added },
        lastCompleted: complete ? new Date(now()).toISOString() : state.lastCompleted,
        retryAt: complete ? now() + 15 * 60 * 1000 : 0
      });
      onProgress?.(state, { done: done.length, added });
      if (!complete) await pause();
    }
    return added;
  }

  scope.RetroMaxCatalog = { titleKey, readScope, saveScope, searchTitles, mergeTitles, applyUpdates, parseBindings, requestPlatform, openStore, refresh };
})(globalThis);
