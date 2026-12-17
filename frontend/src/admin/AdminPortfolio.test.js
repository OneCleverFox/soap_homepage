import React from 'react';
import { createRoot } from 'react-dom/client';
import { act as legacyAct, Simulate } from 'react-dom/test-utils';
import AdminPortfolio, { metaFeedUrl } from './AdminPortfolio';
import portfolioAdminService from '../services/portfolioAdminService';

jest.mock('../services/portfolioAdminService', () => ({
  __esModule: true,
  default: {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    getSeifenOptions: jest.fn(),
    getSeifenformOptions: jest.fn(),
    getVerpackungOptions: jest.fn(),
    getGiessformOptions: jest.fn(),
    getGiesswerkstoffOptions: jest.fn()
  }
}));
jest.mock('../utils/cacheUtils', () => ({ invalidateProductsCache: jest.fn() }));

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
    expect(document.body.textContent).not.toContain('Seife-Konfiguration');
    expect(field('Preis (€)').disabled).toBe(false);

    await act(async () => { Simulate.click(button('Erstellen')); });
    expect(portfolioAdminService.create).not.toHaveBeenCalled();

    await change('Produktname', 'Drachen-Figur 2');
    await change('Gewicht (g)', '60');
    await change('Preis (€)', '19.9');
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
