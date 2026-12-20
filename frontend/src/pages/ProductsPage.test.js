import React from 'react';
import { createRoot } from 'react-dom/client';
import { act as legacyAct } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';
import ProductsPage from './ProductsPage';
import { portfolioAPI } from '../services/api';

jest.mock('../services/api', () => ({ portfolioAPI: { getWithPrices: jest.fn() } }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../contexts/CartContext', () => ({ useCart: () => ({ addToCart: jest.fn() }) }));
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({ isOnline: true, isSlowConnection: false }) }));
jest.mock('../services/stockEventService', () => ({ __esModule: true, default: { subscribe: () => () => {} } }));
jest.mock('../components/LazyImage', () => ({ __esModule: true, default: () => null }));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
const act = React.act || legacyAct;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment; });

const product = (extra) => ({
  _id: 'x', gramm: 100, preis: 10, verkaufspreis: 10, basispreis: 10, aktiv: true,
  bestand: { verfuegbar: true, menge: 4 }, sale: {}, bilder: { hauptbild: { url: '/img' }, galerie: [] }, ...extra
});

const renderPage = async (url) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<MemoryRouter initialEntries={[url]}><ProductsPage /></MemoryRouter>); });
  return { container, unmount: async () => { await act(async () => { root.unmount(); }); container.remove(); } };
};

beforeEach(() => {
  sessionStorage.clear();
  portfolioAPI.getWithPrices.mockResolvedValue({ data: { data: [
    product({ _id: 'a', name: 'Lavendel Seife', kategorie: 'seife', seife: 'Olive', aroma: 'Lavendel' }),
    product({ _id: 'b', name: 'Drachen-Figur', kategorie: 'druck3d', preis: 14.9, verkaufspreis: 14.9, basispreis: 14.9,
      druckDetails: { material: 'PLA', farbe: 'Schwarz' } }),
    product({ _id: 'c', name: 'Holzstern', kategorie: 'deko', preis: 24.9, verkaufspreis: 24.9, basispreis: 24.9,
      dekoDetails: { material: 'Holz', mitBeleuchtung: true } })
  ] } });
});

test('Die Kategorie 3D-Druck zeigt nur 3D-Drucke mit Material und eigener Überschrift', async () => {
  const page = await renderPage('/produkte?kategorie=druck3d');
  try {
    expect(page.container.textContent).toContain('Drachen-Figur');
    expect(page.container.textContent).not.toContain('Lavendel Seife');
    expect(page.container.querySelector('h1').textContent).toBe('3D-Druck');
    expect(page.container.textContent).toContain('1 3D-Drucke verfügbar');
    expect(page.container.textContent).toContain('Material: PLA · Schwarz');
    expect(page.container.textContent).not.toContain('Rohseife');
    expect(page.container.textContent.replace(/\u00a0/g, ' ')).toContain('14.90 €');
  } finally {
    await page.unmount();
  }
});

test('Alle Produkte enthalten 3D-Drucke, aber keine Seifen mehr', async () => {
  const page = await renderPage('/produkte');
  try {
    expect(page.container.textContent).toContain('Drachen-Figur');
    expect(page.container.textContent).not.toContain('Lavendel Seife');
    expect(page.container.textContent).toContain('2 Produkte verfügbar');
    expect(page.container.textContent).toContain('Individuelle Objekte aus dem 3D-Drucker');
    expect(page.container.textContent).not.toMatch(/Seife|Kosmetik/);
  } finally {
    await page.unmount();
  }
});

test('Ein alter Seifen-Filter in der URL zeigt keine Seifen an', async () => {
  const page = await renderPage('/produkte?kategorie=seife');
  try {
    expect(page.container.textContent).not.toContain('Lavendel Seife');
    expect(page.container.textContent).toContain('Drachen-Figur');
  } finally {
    await page.unmount();
  }
});

test('Die Kategorie Deko-Unikate zeigt nur Deko-Unikate mit Lichterketten-Hinweis', async () => {
  const page = await renderPage('/produkte?kategorie=deko');
  try {
    expect(page.container.querySelector('h1').textContent).toBe('Deko-Unikate');
    expect(page.container.textContent).toContain('Holzstern');
    expect(page.container.textContent).not.toContain('Drachen-Figur');
    expect(page.container.textContent).toContain('Holz · mit Lichterkette');
    expect(page.container.textContent).toContain('1 Deko-Unikate verfügbar');
  } finally {
    await page.unmount();
  }
});

test('Die Kategorie Bilder zeigt nur Bilder mit Art und Technik', async () => {
  portfolioAPI.getWithPrices.mockResolvedValue({ data: { data: [
    product({ _id: 'b', name: 'Drachen-Figur', kategorie: 'druck3d', preis: 14.9, verkaufspreis: 14.9, basispreis: 14.9 }),
    product({ _id: 'd', name: 'Mohnfeld', kategorie: 'bilder', preis: 89, verkaufspreis: 89, basispreis: 89,
      bildDetails: { bildart: 'original', technik: 'Acryl', untergrund: 'Leinwand', gerahmt: true } })
  ] } });
  const page = await renderPage('/produkte?kategorie=bilder');
  try {
    expect(page.container.querySelector('h1').textContent).toBe('Bilder');
    expect(page.container.textContent).toContain('Mohnfeld');
    expect(page.container.textContent).not.toContain('Drachen-Figur');
    expect(page.container.textContent).toContain('Original · Acryl auf Leinwand · gerahmt');
    expect(page.container.textContent).toContain('1 Bilder verfügbar');
  } finally {
    await page.unmount();
  }
});
