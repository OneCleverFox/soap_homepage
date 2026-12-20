import { bildDateiname, downloadProduktbild } from './imageDownload';

const antwort = { ok: true, blob: async () => new Blob(['bild'], { type: 'image/jpeg' }) };

afterEach(() => {
  delete navigator.share;
  delete navigator.canShare;
  delete window.matchMedia;
  jest.restoreAllMocks();
});

test('Dateiname aus Produktname ohne Umlaute und Sonderzeichen', () => {
  expect(bildDateiname('Waldszene mit Pilzen (beleuchtet) – groß', 'galerie-2', 'image/png')).toBe('waldszene-mit-pilzen-beleuchtet-gross-galerie-2.png');
  expect(bildDateiname('', 'hauptbild', undefined)).toBe('produkt-hauptbild.jpg');
});

test('Am Handy öffnet sich das Teilen-Menü mit dem Bild', async () => {
  global.fetch = jest.fn(async () => antwort);
  window.matchMedia = jest.fn(() => ({ matches: true }));
  navigator.canShare = jest.fn(() => true);
  navigator.share = jest.fn(async () => {});

  expect(await downloadProduktbild('https://api/portfolio/p1/hauptbild', 'Waldszene Schnecken', 'hauptbild')).toBe('geteilt');
  expect(global.fetch).toHaveBeenCalledWith('https://api/portfolio/p1/hauptbild');
  const { files } = navigator.share.mock.calls[0][0];
  expect(files[0].name).toBe('waldszene-schnecken-hauptbild.jpg');
});

test('Am Computer wird die Datei direkt heruntergeladen; Fehler vom Server werden gemeldet', async () => {
  global.fetch = jest.fn(async () => antwort);
  window.matchMedia = jest.fn(() => ({ matches: false }));
  URL.createObjectURL = jest.fn(() => 'blob:x');
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function klick() {
    expect(this.download).toBe('herzschale-galerie-1.jpg');
  });

  expect(await downloadProduktbild('https://api/portfolio/p2/galerie/0', 'Herzschale', 'galerie-1')).toBe('heruntergeladen');
  expect(click).toHaveBeenCalledTimes(1);

  global.fetch = jest.fn(async () => ({ ok: false, status: 404 }));
  await expect(downloadProduktbild('https://api/x', 'Herzschale', 'hauptbild')).rejects.toThrow('HTTP 404');
});
