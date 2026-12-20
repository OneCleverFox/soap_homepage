import fs from 'fs';
import path from 'path';

// Führt public/sw.js mit nachgebildetem Cache und fetch aus und liefert die Antwort des fetch-Handlers
const ladeServiceWorker = ({ netzwerk, cacheInhalt = {} }) => {
  const listeners = {};
  const speicher = new Map(Object.entries(cacheInhalt));
  const cache = {
    match: jest.fn(async (request) => speicher.get(request.url)),
    put: jest.fn(async (request, response) => { speicher.set(request.url, response); })
  };
  const umgebung = {
    self: { addEventListener: (typ, fn) => { listeners[typ] = fn; }, skipWaiting: jest.fn(), clients: { claim: jest.fn() } },
    caches: { open: jest.fn(async () => cache), keys: jest.fn(async () => []), delete: jest.fn() },
    fetch: jest.fn(netzwerk),
    Response: class { constructor(body, init) { this.body = body; this.status = init?.status; } },
    URL
  };
  const code = fs.readFileSync(path.join(__dirname, '../../public/sw.js'), 'utf8');
  // eslint-disable-next-line no-new-func
  new Function(...Object.keys(umgebung), code)(...Object.values(umgebung));

  const anfrage = async (url, headers = {}) => {
    let antwort;
    const request = { url, method: 'GET', headers: { has: (name) => name in headers } };
    listeners.fetch({ request, respondWith: (promise) => { antwort = promise; } });
    return antwort ? antwort : 'nicht abgefangen';
  };
  return { anfrage, cache, fetch: umgebung.fetch };
};

const antwort = (text) => ({ ok: true, text, clone() { return this; } });
const API = 'https://backend.example/api/portfolio';

test('Produktdaten kommen immer frisch vom Server – der Cache dient nur als Offline-Fallback', async () => {
  const sw = ladeServiceWorker({ netzwerk: async () => antwort('117 Produkte'), cacheInhalt: { [API]: antwort('115 Produkte (alt)') } });
  expect((await sw.anfrage(API)).text).toBe('117 Produkte');

  const offline = ladeServiceWorker({ netzwerk: async () => { throw new Error('offline'); }, cacheInhalt: { [API]: antwort('115 Produkte (alt)') } });
  expect((await offline.anfrage(API)).text).toBe('115 Produkte (alt)');
});

test('Angemeldete Admin-Anfragen werden nicht über den Cache geleitet', async () => {
  const sw = ladeServiceWorker({ netzwerk: async () => antwort('frisch') });
  expect(await sw.anfrage(`${API}?includeUnavailable=true`, { Authorization: 'Bearer x' })).toBe('nicht abgefangen');
  expect(sw.cache.put).not.toHaveBeenCalled();
});

test('Produktbilder kommen sofort aus dem Cache und werden im Hintergrund aktualisiert', async () => {
  const bild = `${API}/abc/hauptbild.jpg`;
  const sw = ladeServiceWorker({ netzwerk: async () => antwort('neues Bild'), cacheInhalt: { [bild]: antwort('altes Bild') } });
  expect((await sw.anfrage(bild)).text).toBe('altes Bild');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(sw.fetch).toHaveBeenCalledTimes(1);
  expect(sw.cache.put).toHaveBeenCalled();
});
