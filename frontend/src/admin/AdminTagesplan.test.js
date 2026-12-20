import React from 'react';
import { createRoot } from 'react-dom/client';
import { act as legacyAct, Simulate } from 'react-dom/test-utils';
import AdminTagesplan from './AdminTagesplan';
import { dashboardAPI } from '../services/api';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
jest.mock('../services/api', () => ({ dashboardAPI: { getAufgaben: jest.fn() } }));

const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
const act = React.act || legacyAct;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment; });

const render = async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => { root.render(<AdminTagesplan refreshKey={0} />); });
  return { container, cleanup: async () => { await act(async () => { root.unmount(); }); container.remove(); } };
};

test('zeigt Aufgaben nach Priorität mit Sprung zur passenden Seite sowie Nachproduktion und Einkaufsliste', async () => {
  dashboardAPI.getAufgaben.mockResolvedValue({ data: { data: {
    aufgaben: [
      { id: 'versenden', prioritaet: 'hoch', bereich: 'Bestellungen', titel: '2 Bestellung(en) versenden', details: 'älteste seit 3 Tag(en)', link: '/admin/bestellungen?status=verpackt' },
      { id: 'sumup', prioritaet: 'niedrig', bereich: 'Verkauf', titel: 'SumUp-Kasse aktualisieren', details: '4 Änderungen', link: '/admin/portfolio' }
    ],
    nachproduktion: [{ _id: 'p1', name: 'Herzschale', kategorie: 'werkstuck', bestand: 0, verkauft: 8, reichweiteTage: 0, vorschlag: 2, dringlichkeit: 'ausverkauft' }],
    bestseller: [{ _id: 'p1', name: 'Herzschale', kategorie: 'werkstuck', bestand: 0, verkauft: 8, reichweiteTage: 0, dringlichkeit: 'ausverkauft' }],
    einkaufsliste: [{ typ: 'Gießwerkstoff', bezeichnung: 'Profiplast 200', bestand: 0, mindestbestand: 1000, einheit: 'g', vorschlag: 4500, leer: true }]
  } } });
  const { container, cleanup } = await render();
  try {
    const text = container.textContent;
    expect(text).toContain('1 dringend');
    expect(text.indexOf('2 Bestellung(en) versenden')).toBeLessThan(text.indexOf('SumUp-Kasse aktualisieren'));
    expect(text).toContain('+2');
    expect(text).toContain('Profiplast 200');
    expect(text).toContain('4.500 g');

    const eintrag = Array.from(container.querySelectorAll('[role="button"]')).find((el) => el.textContent.includes('versenden'));
    await act(async () => { Simulate.click(eintrag); });
    expect(mockNavigate).toHaveBeenCalledWith('/admin/bestellungen?status=verpackt');
  } finally {
    await cleanup();
  }
});

test('meldet „Alles erledigt“, wenn keine Aufgaben offen sind', async () => {
  dashboardAPI.getAufgaben.mockResolvedValue({ data: { data: { aufgaben: [], nachproduktion: [], bestseller: [], einkaufsliste: [] } } });
  const { container, cleanup } = await render();
  try {
    expect(container.textContent).toContain('Alles erledigt');
  } finally {
    await cleanup();
  }
});
