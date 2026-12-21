import React from 'react';
import { createRoot } from 'react-dom/client';
import { act as legacyAct, Simulate } from 'react-dom/test-utils';
import AdminPortfolio, { metaFeedUrl, metaCatalogIssues, matchesProductName } from './AdminPortfolio';
import portfolioAdminService from '../services/portfolioAdminService';
import { shrinkImageForUpload } from '../utils/imageResize';
import { downloadProduktbild } from '../utils/imageDownload';

jest.mock('../services/portfolioAdminService', () => ({
  __esModule: true,
  default: {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    uploadImage: jest.fn(),
    getById: jest.fn(),
    getSeifenOptions: jest.fn(),
    getSeifenformOptions: jest.fn(),
    getVerpackungOptions: jest.fn(),
    getGiessformOptions: jest.fn(),
    getGiesswerkstoffOptions: jest.fn()
  }
}));
jest.mock('../utils/cacheUtils', () => ({ invalidateProductsCache: jest.fn() }));
jest.mock('../utils/imageResize', () => ({ shrinkImageForUpload: jest.fn(async (file) => file) }));
jest.mock('../utils/imageDownload', () => ({ downloadProduktbild: jest.fn() }));

const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
const act = React.act || legacyAct;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment; });

const button = (text) => Array.from(document.querySelectorAll('button')).find((item) => item.textContent.trim() === text);
const field = (text) => {
  const label = Array.from(document.querySelectorAll('label')).find((item) => item.textContent.startsWith(text));
  return document.getElementById(label.htmlFor);
};
const change = (name, value) => act(async () => { Simulate.change(field(name), { target: { name: field(name).name, value } }); });
const choose = async (selectIndex, optionText) => {
  const select = document.querySelectorAll('[role="dialog"] .MuiSelect-select')[selectIndex];
  await act(async () => { Simulate.mouseDown(select, { button: 0 }); });
  const option = Array.from(document.querySelectorAll('[role="listbox"] [role="option"]')).find((item) => item.textContent === optionText);
  await act(async () => { Simulate.click(option); });
};

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ data: [] }) }));
  portfolioAdminService.getAll.mockResolvedValue({ data: [{
    _id: 'p1', kategorie: 'druck3d', name: 'Drachen-Figur', gramm: 45, preis: 14.9, aktiv: true,
    druckDetails: { material: 'PLA', farbe: 'Schwarz' }, abmessungen: { laenge: 12, breite: 8, hoehe: 20 }
  }] });
  [portfolioAdminService.getSeifenOptions, portfolioAdminService.getSeifenformOptions, portfolioAdminService.getVerpackungOptions,
    portfolioAdminService.getGiessformOptions, portfolioAdminService.getGiesswerkstoffOptions].forEach((mock) => mock.mockResolvedValue([]));
  portfolioAdminService.create.mockResolvedValue({ data: {} });
});

test('3D-Druck-Produkte erscheinen in der Kategorie-Navigation und als Karte mit Material und Maßen', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(container.textContent).toContain('3D-Druck');
    expect(container.textContent).toContain('Drachen-Figur');
    expect(container.textContent).toContain('PLA · Schwarz • 45g');
    expect(container.textContent).toContain('Abmessungen: 12x8x20cm');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Neues 3D-Druck-Produkt braucht nur Basisdaten, Verkaufspreis und 3D-Druck-Details', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    await act(async () => { Simulate.click(button('Neues Produkt')); });
    await choose(0, '3D-Druck');
    expect(document.body.textContent).toContain('3D-Druck-Details');
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Nicht lebensmittelecht');
    expect(document.body.textContent).not.toContain('Seife-Konfiguration');
    expect(field('Preis (€)').disabled).toBe(false);

    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();

    await change('Produktname', 'Drachen-Figur 2');
    await change('Preis (€)', '19.9');
    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Bitte noch ausfüllen: Gewicht (g).');

    await change('Gewicht (g)', '60');
    await change('Farbe', 'Silk Gold');
    await change('Länge (cm)', '10');
    await choose(1, 'PETG');
    expect(field('Hitzebeständig bis (°C)').value).toBe('70');
    expect(document.body.textContent).toContain('Richtwert PETG: ca. 70 °C');
    expect(field('Lange Beschreibung').value).toContain('PETG');
    expect(field('Sicherheits- und Warnhinweise').value).toContain('über ca. 70 °C');
    await act(async () => { Simulate.click(button('Erstellen')); });

    expect(portfolioAdminService.create).toHaveBeenCalledTimes(1);
    const payload = portfolioAdminService.create.mock.calls[0][0];
    expect(payload).toEqual(expect.objectContaining({
      kategorie: 'druck3d', name: 'Drachen-Figur 2', gramm: '60', preis: '19.9',
      seife: '', aroma: '', seifenform: '', verpackung: ''
    }));
    expect(payload.druckDetails).toEqual(expect.objectContaining({
      material: 'PETG', farbe: 'Silk Gold', temperaturbestaendigkeit: '70', nichtFuerKinder: true
    }));
    expect(payload.beschreibung.lang).toContain('PETG');
    expect(payload.beschreibung.anwendung).toContain('Spülmaschine');
    expect(payload.abmessungen.laenge).toBe('10');
    expect(payload.gpsr.zielgruppe).toBe('Nicht geeignet für Kinder unter 14 Jahren.');
    expect(payload.gpsr.warnhinweise).toContain('Kein Spielzeug');
    expect(payload).not.toHaveProperty('giessform');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Die Option "Nicht für Kinder geeignet" lässt sich abwählen und entfernt die Kinder-Warnhinweise', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    await act(async () => { Simulate.click(button('Neues Produkt')); });
    await choose(0, '3D-Druck');
    await choose(1, 'PLA');
    const toggle = () => document.querySelector('input[name="druckDetails.nichtFuerKinder"]');
    expect(toggle().checked).toBe(true);
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Kein Spielzeug');
    await act(async () => { Simulate.change(toggle(), { target: { name: 'druckDetails.nichtFuerKinder', type: 'checkbox', checked: false } }); });
    expect(toggle().checked).toBe(false);
    const warnhinweise = field('Sicherheits- und Warnhinweise').value;
    expect(warnhinweise).not.toContain('Kein Spielzeug');
    expect(warnhinweise).toContain('über ca. 55 °C');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Neues Deko-Unikat mit festem Endpreis; die Lichterkette ergänzt Batterieangaben und -hinweise', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(container.textContent).toContain('Deko-Unikate');
    await act(async () => { Simulate.click(button('Neues Produkt')); });
    await choose(0, 'Deko-Unikat (z. B. Holz, Lichterkette)');
    expect(document.body.textContent).toContain('Deko-Details');
    expect(document.body.textContent).toContain('Fester Endpreis für Kunden');
    expect(field('Preis (€)').disabled).toBe(false);
    expect(document.querySelector('input[name="dekoDetails.batterietyp"]')).toBeNull();
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Von offenem Feuer');
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Nicht lebensmittelecht');
    expect(field('Sicherheits- und Warnhinweise').value).not.toContain('Batterien');

    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();

    const lichterkette = () => document.querySelector('input[name="dekoDetails.mitBeleuchtung"]');
    await act(async () => { Simulate.change(lichterkette(), { target: { name: 'dekoDetails.mitBeleuchtung', type: 'checkbox', checked: true } }); });
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Batterien außerhalb der Reichweite von Kindern');

    await change('Produktname', 'Holzstern mit Licht');
    await change('Preis (€)', '24.9');
    await change('Material', 'Holz (Kiefer)');
    await change('Batterietyp', '2 × AA');
    expect(field('Gewicht (g, optional)').required).toBe(false);
    await act(async () => { Simulate.click(button('Erstellen')); });

    expect(portfolioAdminService.create).toHaveBeenCalledTimes(1);
    const payload = portfolioAdminService.create.mock.calls[0][0];
    expect(payload).not.toHaveProperty('gramm');
    expect(payload).toEqual(expect.objectContaining({ kategorie: 'deko', preis: '24.9', seife: '', aroma: '' }));
    expect(payload.dekoDetails).toEqual(expect.objectContaining({ material: 'Holz (Kiefer)', mitBeleuchtung: true, batterietyp: '2 × AA', batterienEnthalten: false }));
    expect(payload.gpsr.verwendungszweck).toBe('Handgefertigter Dekorationsartikel für den Innenbereich.');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Der Katalog-Dialog zeigt den absoluten Feed-Link für Produktion und lokale Entwicklung', async () => {
  expect(metaFeedUrl('https://api.example/api/', 'http://localhost:3000')).toBe('https://api.example/api/feeds/meta-katalog.csv');
  expect(metaFeedUrl('/api', 'http://localhost:3000')).toBe('http://localhost:3000/api/feeds/meta-katalog.csv');
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    await act(async () => { Simulate.click(button('WhatsApp-/Meta-Katalog')); });
    expect(document.body.textContent).toContain('Produkte in WhatsApp Business anzeigen');
    expect(field('Feed-Link').value).toMatch(/\/feeds\/meta-katalog\.csv$/);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Aktive Produkte ohne Hauptbild oder Preis werden als nicht im Meta-Katalog gekennzeichnet', async () => {
  expect(metaCatalogIssues({ aktiv: true, hatHauptbild: false, preis: 5 })).toEqual(['kein Hauptbild']);
  expect(metaCatalogIssues({ aktiv: true, hatHauptbild: false, preis: 0 })).toEqual(['kein Hauptbild', 'kein Preis']);
  expect(metaCatalogIssues({ aktiv: true, hatHauptbild: true, preis: 0, kategorie: 'plotter' })).toEqual([]);
  expect(metaCatalogIssues({ aktiv: true, hatHauptbild: true, preis: 5 })).toEqual([]);
  expect(metaCatalogIssues({ aktiv: false, hatHauptbild: false, preis: 0 })).toEqual([]);
  portfolioAdminService.getAll.mockResolvedValue({ data: [
    { _id: 'a', kategorie: 'druck3d', name: 'Ohne Bild', gramm: 10, preis: 5, aktiv: true, hatHauptbild: false },
    { _id: 'b', kategorie: 'druck3d', name: 'Mit Bild', gramm: 10, preis: 5, aktiv: true, hatHauptbild: true },
    { _id: 'c', kategorie: 'druck3d', name: 'Inaktiv ohne Bild', gramm: 10, preis: 5, aktiv: false, hatHauptbild: false }
  ] });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(container.textContent).toContain('1 aktives Produkt wird nicht in den WhatsApp-/Meta-Katalog übertragen');
    expect(container.textContent).toContain('weil Hauptbild oder Preis fehlen: Ohne Bild.');
    const hints = Array.from(container.querySelectorAll('.MuiCard-root')).filter((card) => card.textContent.includes('Nicht im WhatsApp-/Meta-Katalog'));
    expect(hints).toHaveLength(1);
    expect(hints[0].textContent).toContain('Ohne Bild');
    expect(hints[0].textContent).toContain('kein Hauptbild');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Galerie-Miniaturen zeigen auf das Backend und fehlende Hauptbilder werden als solche angezeigt', async () => {
  portfolioAdminService.getAll.mockResolvedValue({ data: [{
    _id: 'g1', kategorie: 'werkstuck', name: 'Blumenanhänger', gramm: 9, preis: 2, aktiv: false, hatHauptbild: false,
    bilder: { hauptbild: { url: '/api/portfolio/g1/image/main?t=1' }, galerie: [{ url: '/api/portfolio/g1/image/gallery/0?t=1' }] }
  }] });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    const thumbnail = container.querySelector('img[alt="Galerie 1"]');
    expect(thumbnail.getAttribute('src')).toMatch(/^https?:\/\/[^/]+\/api\/portfolio\/g1\/image\/gallery\/0\?t=1$/);
    const main = container.querySelector('img[alt="Blumenanhänger"]');
    expect(atob(main.getAttribute('src').split(',')[1])).toContain('Kein Hauptbild');
    expect(container.querySelector('[aria-label="Hauptbild herunterladen"]')).toBeNull();
    await act(async () => { Simulate.click(container.querySelector('[aria-label="Galeriebild 1 herunterladen"]')); });
    expect(downloadProduktbild).toHaveBeenCalledWith(expect.stringMatching(/\/portfolio\/g1\/galerie\/0$/), 'Blumenanhänger', 'galerie-1');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('SumUp-Hinweis zeigt neue und geänderte Produkte; der Export fragt nach Kategorien und lädt nur diese', async () => {
  localStorage.removeItem('sumupExportKategorien');
  const status = {
    letzterExport: '2026-12-01T10:00:00Z', neu: ['Holzstern'], geaendert: ['Teelicht', 'Lavendelseife'], entfernt: ['Alte Vase'],
    proKategorie: { deko: { gesamt: 2, neu: 1, geaendert: 0 }, werkstuck: { gesamt: 5, neu: 0, geaendert: 1 }, seife: { gesamt: 17, neu: 0, geaendert: 1 } }
  };
  global.fetch = jest.fn((url) => Promise.resolve(String(url).includes('sumup-status')
    ? { ok: true, json: () => Promise.resolve({ success: true, data: status }) }
    : String(url).includes('sumup-csv')
      ? { ok: true, blob: () => Promise.resolve(new Blob(['csv'])) }
      : { json: () => Promise.resolve({ data: [] }) }));
  URL.createObjectURL = jest.fn(() => 'blob:x');
  URL.revokeObjectURL = jest.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    // Seifen sind standardmäßig nicht gewählt und zählen daher nicht mit
    expect(container.textContent).toContain('SumUp: 2 Produkte sind neu oder geändert – „SumUp: Änderungen“ herunterladen und in SumUp importieren.');
    expect(container.textContent).not.toContain('Holzstern');
    expect(container.textContent).toContain('in SumUp bitte manuell entfernen: Alte Vase');
    await act(async () => { Simulate.click(button('SumUp: Änderungen (2)')); });
    expect(document.body.textContent).toContain('Deko-Unikate (1 neu/geändert)');
    const werkstuecke = Array.from(document.querySelectorAll('[role="dialog"] label')).find((l) => l.textContent.startsWith('Werkstücke'));
    await act(async () => { Simulate.change(werkstuecke.querySelector('input'), { target: { checked: false } }); });
    expect(JSON.parse(localStorage.getItem('sumupExportKategorien'))).toEqual(['druck3d', 'deko', 'bilder', 'plotter', 'schmuck']);
    await act(async () => { Simulate.click(button('CSV herunterladen')); });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/admin/portfolio/export/sumup-csv?all=1&images=0&nur=aenderungen&kategorien=druck3d,deko,bilder,plotter,schmuck'), expect.any(Object));
  } finally {
    localStorage.removeItem('sumupExportKategorien');
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Neue Bild-Kategorie wird bei einer älteren gespeicherten SumUp-Auswahl automatisch mitgewählt', async () => {
  localStorage.setItem('sumupExportKategorien', JSON.stringify(['druck3d', 'deko']));
  localStorage.removeItem('sumupExportKategorienBekannt');
  global.fetch = jest.fn((url) => Promise.resolve(String(url).includes('sumup-status')
    ? { ok: true, json: () => Promise.resolve({ success: true, data: { neu: [], geaendert: [], entfernt: [], proKategorie: {} } }) }
    : { json: () => Promise.resolve({ data: [] }) }));
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    await act(async () => { Simulate.click(button('SumUp: alle')); });
    const gewaehlt = Array.from(document.querySelectorAll('[role="dialog"] label'))
      .filter((label) => label.querySelector('input:checked')).map((label) => label.textContent.split(' (')[0]);
    expect(gewaehlt).toEqual(['3D-Druck', 'Deko-Unikate', 'Bilder', 'Plotterarbeiten']);
  } finally {
    localStorage.removeItem('sumupExportKategorien');
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Mehrere Galeriebilder werden nacheinander hochgeladen; Fehler zeigen den Grund an', async () => {
  let finishFirst;
  shrinkImageForUpload.mockImplementation(async (file) => file);
  portfolioAdminService.uploadImage
    .mockImplementationOnce(() => new Promise((resolve) => { finishFirst = resolve; }))
    .mockRejectedValueOnce(new Error('Das Bild ist größer als 10 MB. Bitte ein kleineres Bild wählen.'));
  portfolioAdminService.getById.mockResolvedValue({ data: { _id: 'p1', kategorie: 'druck3d', name: 'Drachen-Figur', gramm: 45, preis: 14.9, aktiv: true } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    const input = container.querySelector('#galerie-upload-p1');
    const files = [new File(['a'], 'eins.jpg', { type: 'image/jpeg' }), new File(['b'], 'zwei.jpg', { type: 'image/jpeg' })];
    await act(async () => { Simulate.change(input, { target: { files } }); });
    expect(portfolioAdminService.uploadImage).toHaveBeenCalledTimes(1);
    await act(async () => { finishFirst({ success: true }); });
    expect(portfolioAdminService.uploadImage).toHaveBeenCalledTimes(2);
    expect(shrinkImageForUpload.mock.calls.map(([file]) => file.name)).toEqual(['eins.jpg', 'zwei.jpg']);
    expect(portfolioAdminService.uploadImage.mock.calls[1][1].get('image').name).toBe('zwei.jpg');
    expect(container.textContent).toContain('Bild „zwei.jpg“ konnte nicht hochgeladen werden: Das Bild ist größer als 10 MB.');
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Die Anzahl je Kategorie folgt den Filtern für Status, Sale und Suche', async () => {
  portfolioAdminService.getAll.mockResolvedValue({ data: [
    { _id: 'a', kategorie: 'druck3d', name: 'Drache', preis: 10, aktiv: true },
    { _id: 'b', kategorie: 'druck3d', name: 'Engel', preis: 10, aktiv: false },
    { _id: 'c', kategorie: 'deko', name: 'Waldszene', preis: 12, aktiv: true, sale: { isOnSale: true, discountPercent: 10 } }
  ] });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const zaehler = () => Object.fromEntries(Array.from(container.querySelectorAll('.MuiListItemText-root'))
    .map((el) => [el.querySelector('.MuiListItemText-primary')?.textContent, el.querySelector('.MuiListItemText-secondary')?.textContent])
    .filter(([, zahl]) => /Artikel/.test(zahl || '')));
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(zaehler()).toEqual(expect.objectContaining({ 'Alle Produkte': '3 Artikel', '3D-Druck': '2 Artikel', 'Deko-Unikate': '1 Artikel' }));

    await act(async () => { Simulate.click(Array.from(container.querySelectorAll('button')).find((b) => b.value === 'aktiv')); });
    expect(zaehler()).toEqual(expect.objectContaining({ 'Alle Produkte': '2 von 3 Artikel', '3D-Druck': '1 von 2 Artikel', 'Deko-Unikate': '1 von 1 Artikel' }));

    await act(async () => { Simulate.click(Array.from(container.querySelectorAll('button')).find((b) => b.value === 'sale')); });
    expect(zaehler()).toEqual(expect.objectContaining({ 'Alle Produkte': '1 von 3 Artikel', '3D-Druck': '0 von 2 Artikel', 'Deko-Unikate': '1 von 1 Artikel' }));
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Die Suche filtert nur nach dem Produktnamen, unabhängig von Groß-/Kleinschreibung und Umlauten', async () => {
  expect(matchesProductName('Glückslicht (rund)', 'gluckslicht')).toBe(true);
  expect(matchesProductName('Glückslicht (rund)', '  RUND ')).toBe(true);
  expect(matchesProductName('Teelicht', 'Holz')).toBe(false);
  portfolioAdminService.getAll.mockResolvedValue({ data: [
    { _id: 'a', kategorie: 'werkstuck', name: 'Glückslicht (rund)', gramm: 100, preis: 5, aktiv: true, beschreibung: { kurz: 'Holz' } },
    { _id: 'b', kategorie: 'werkstuck', name: 'Teelicht Lotus', gramm: 80, preis: 3, aktiv: true, beschreibung: { kurz: 'Glückslicht-Ersatz' } },
    { _id: 'c', kategorie: 'druck3d', name: 'Lesezeichen Herz', gramm: 7, preis: 4, aktiv: true }
  ] });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const cardNames = () => Array.from(container.querySelectorAll('.MuiCard-root h3')).map((h) => h.textContent);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(cardNames()).toHaveLength(3);
    const search = container.querySelector('input[aria-label="Produktname suchen"]');
    await act(async () => { Simulate.change(search, { target: { value: 'gluckslicht' } }); });
    expect(cardNames()).toEqual(['Glückslicht (rund)']);
    expect(container.textContent).toContain('Suche: „gluckslicht“');
    await act(async () => { Simulate.change(search, { target: { value: 'xyz' } }); });
    expect(container.textContent).toContain('Kein Produktname enthält „xyz“.');
    await act(async () => { Simulate.click(button('Suche löschen')); });
    expect(cardNames()).toHaveLength(3);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Sale ohne Rabatt wird nicht gespeichert, damit das Produkt sicher als Sale im Shop und im Meta-Katalog erscheint', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    await act(async () => { Simulate.click(button('Neues Produkt')); });
    await choose(0, '3D-Druck');
    await change('Produktname', 'Sale-Test');
    await change('Gewicht (g)', '10');
    await change('Preis (€)', '10');
    const saleSwitch = document.querySelector('input[name="sale.isOnSale"]');
    await act(async () => { Simulate.change(saleSwitch, { target: { name: 'sale.isOnSale', type: 'checkbox', checked: true } }); });
    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('der Rabatt steht auf 0 %');
    await change('Rabatt (%)', '20');
    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).toHaveBeenCalledWith(expect.objectContaining({
      sale: expect.objectContaining({ isOnSale: true, discountPercent: 20 })
    }));
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test('Neues Bild: fester Preis ohne Gewicht, Glas-Hinweis per Schalter und Aktivschalten erst nach Rechtebestätigung', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const toggle = (name, checked) => act(async () => {
    Simulate.change(document.querySelector(`input[name="${name}"]`), { target: { name, type: 'checkbox', checked } });
  });
  try {
    await act(async () => { root.render(<AdminPortfolio />); });
    expect(container.textContent).toContain('Bilder');
    await act(async () => { Simulate.click(button('Neues Produkt')); });
    await choose(0, 'Bild (Original oder Druck)');
    expect(document.body.textContent).toContain('Bild-Details');
    expect(field('Gewicht (g, optional)').required).toBe(false);
    expect(field('Sicherheits- und Warnhinweise').value).toContain('trockenen Innenräumen');
    expect(field('Sicherheits- und Warnhinweise').value).not.toContain('Nicht lebensmittelecht');

    await change('Produktname', 'Mohnfeld');
    await change('Preis (€)', '89');
    await change('Technik', 'Acryl');
    await change('Malgrund / Material', 'Leinwand auf Keilrahmen');
    await change('Breite (cm)', '40');
    await change('Höhe (cm)', '50');
    await toggle('bildDetails.gerahmt', true);
    await toggle('bildDetails.mitGlas', true);
    expect(field('Sicherheits- und Warnhinweise').value).toContain('Glas ist zerbrechlich');
    await toggle('aktiv', true);

    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Urheber- und Nutzungsrechte am Motiv vorliegen');

    await toggle('bildDetails.rechteBestaetigt', true);
    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).toHaveBeenCalledTimes(1);
    const payload = portfolioAdminService.create.mock.calls[0][0];
    expect(payload).toEqual(expect.objectContaining({ kategorie: 'bilder', preis: '89', aktiv: true, seife: '' }));
    expect(payload).not.toHaveProperty('gramm');
    expect(payload.bildDetails).toEqual(expect.objectContaining({ technik: 'Acryl', gerahmt: true, mitGlas: true, rechteBestaetigt: true }));
    expect(payload.abmessungen).toEqual(expect.objectContaining({ breite: '40', hoehe: '50' }));
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});
