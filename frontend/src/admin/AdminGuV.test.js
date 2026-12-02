import React from 'react';
import { createRoot } from 'react-dom/client';
import { act as legacyAct, Simulate } from 'react-dom/test-utils';
import AdminGuV from './AdminGuV';
import api from '../services/api';

jest.mock('../services/api', () => ({ get: jest.fn(), post: jest.fn(), put: jest.fn() }));
jest.mock('react-hot-toast', () => ({ success: jest.fn(), error: jest.fn() }));

const previousActEnvironment = globalThis.IS_REACT_ACT_ENVIRONMENT;
const act = React.act || legacyAct;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = previousActEnvironment; });

const button = (text) => Array.from(document.querySelectorAll('button')).find((item) => item.textContent.trim() === text);
const field = (text) => {
	const label = Array.from(document.querySelectorAll('label')).find((item) => item.textContent.startsWith(text));
	return document.getElementById(label.htmlFor);
};

test('Fahrtkosten können bestätigt gespeichert und nach Änderungen erneut geprüft werden', async () => {
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: new Date().getFullYear(), kategorien: [] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: [], pagination: { total: 0 } } });
	});

	api.post.mockResolvedValue({ data: { success: true } });
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		await act(async () => { Simulate.click(button('Fahrtkosten')); });
		for (const [label, value] of [['Start', 'Zuhause'], ['Ziel', 'Lieferant'], ['Geschäftlicher Anlass', 'Material'], ['Tatsächlich gefahrene Kilometer', '4,35']]) {
			await act(async () => { Simulate.change(field(label), { target: { value } }); });
		}
		expect(document.body.textContent).toContain('1,31');
		let checkbox = document.querySelector('input[type="checkbox"]');
		await act(async () => { Simulate.change(checkbox, { target: { checked: true } }); });
		expect(checkbox.checked).toBe(true);
		await act(async () => { Simulate.change(field('Ziel'), { target: { value: 'Markt' } }); });
		expect(checkbox.checked).toBe(false);
		await act(async () => { Simulate.change(checkbox, { target: { checked: true } }); });
		await act(async () => { Simulate.click(button('Speichern')); });
		expect(api.post).toHaveBeenCalledWith('/guv-rechnung/fahrtkosten', expect.objectContaining({
			start: 'Zuhause', ziel: 'Markt', anlass: 'Material', kilometer: '4,35', bestaetigt: true
		}));
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Fahrtkosten zeigen in beiden Listenspalten nur Anlass und Kilometer', async () => {
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: 2026, kategorien: ['fahrtkosten'] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: [{
			_id: 'fahrt1', datum: '2026-12-02', typ: 'sonstiges', betrag: 24.96,
			beschreibung: 'Fahrt: Lange Startadresse - Lange Zieladresse; Anlass: Weihnachtsverkauf',
			fahrt: { start: 'Lange Startadresse', ziel: 'Lange Zieladresse', anlass: 'Weihnachtsverkauf', kilometer: 83.2 }
		}], pagination: { total: 1 } } });
	});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent.includes('Weihnachtsverkauf'));
		expect(row.cells[0].textContent.replace(/\u00a0/g, ' ')).toContain('Weihnachtsverkauf (83,2 km)');
		expect(row.cells[3].textContent.replace(/\u00a0/g, ' ')).toBe('Weihnachtsverkauf (83,2 km)');
		expect(row.textContent).not.toContain('Lange Startadresse');
		expect(row.textContent).not.toContain('Lange Zieladresse');
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Jahres- und Typfilter zeigen vorhandene Werte und filtern nach Tabellenkategorie', async () => {
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [
			{ id: 'fahrtkosten', label: 'Fahrtkosten' },
			{ id: 'verpackung_versand', label: 'Verpackung und Versand' }
		] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [
			{ year: 2026, kategorien: ['fahrtkosten', 'verpackung_versand'] },
			{ year: 2024, kategorien: ['fahrtkosten'] }
		] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: [
			{ _id: 'a', datum: '2026-01-01', typ: 'sonstiges', betrag: 1, beschreibung: 'Fahrt', steuerKategorie: 'fahrtkosten' },
			{ _id: 'b', datum: '2026-01-01', typ: 'einkauf', betrag: 2, beschreibung: 'Versand', steuerKategorie: 'verpackung_versand' }
		], pagination: { total: 2 } } });
	});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		const chips = container.querySelectorAll('tbody .MuiChip-root');
		expect(chips).toHaveLength(2);
		expect(chips[0].className).not.toBe(chips[1].className);
		await act(async () => { Simulate.mouseDown(field('Geschäftsjahr'), { button: 0 }); });
		const years = Array.from(document.querySelectorAll('[role="option"]')).map((item) => item.textContent);
		expect(years).toEqual(['2026', '2024']);
		await act(async () => { Simulate.click(Array.from(document.querySelectorAll('[role="option"]')).find((item) => item.textContent === '2026')); });
		await act(async () => { Simulate.mouseDown(field('Typ-Filter'), { button: 0 }); });
		const options = Array.from(document.querySelectorAll('[role="option"]'));
		expect(options.map((item) => item.textContent)).toEqual(['Alle Typen', 'Fahrtkosten', 'Verpackung und Versand']);
		await act(async () => { Simulate.click(options[1]); });
		expect(api.get).toHaveBeenCalledWith('/guv-rechnung', expect.objectContaining({
			params: expect.objectContaining({ geschaeftsjahr: 2026, kategorie: 'fahrtkosten' })
		}));
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Überschuss zeigt bei Prüfpunkten die vorläufige Differenz ohne offene Forderungen', async () => {
	let pending = true;
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: 2026, kategorien: [] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: {
			year: 2026, totals: { income: 927.46, expenses: 2526.81, result: pending ? null : -1599.35 },
			warnings: pending ? ['Ausgabe A-0026: Abziehbaren Betrag prüfen; nicht eingerechnet.'] : [],
			categoryTotals: [], expenses: []
		} } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 36 } } });
		return Promise.resolve({ data: { data: [], pagination: { total: 0 } } });
	});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		const card = Array.from(container.querySelectorAll('.MuiCard-root')).find((item) => item.textContent.includes('Überschuss (vereinfacht)'));
		expect(card.textContent.replace(/\u00a0/g, ' ')).toContain('-1.599,35 €');
		expect(card.textContent).toContain('Vorläufig');
		expect(card.textContent).toContain('1 Prüfpunkt offen');
		await act(async () => { Simulate.click(button('Prüfpunkte ansehen')); });
		expect(document.body.textContent).toContain('Ausgabe A-0026: Abziehbaren Betrag prüfen');
		expect(document.body.textContent).toContain('Nicht abschließend – Prüfpunkte offen');
		await act(async () => { Simulate.click(button('Schließen')); });
		pending = false;
		await act(async () => { Simulate.click(button('Aktualisieren')); });
		expect(card.textContent.replace(/\u00a0/g, ' ')).toContain('-1.599,35 €');
		expect(card.textContent).not.toContain('Vorläufig');
		expect(button('Prüfpunkte ansehen')).toBeUndefined();
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Teilabzüge bleiben editierbar, Fahrtkosten erfordern einen Bestätigungshaken', async () => {
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [
			{ id: 'rohstoffe', label: 'Waren, Roh- und Hilfsstoffe', review: false },
			{ id: 'gwg', label: 'Geringwertige Arbeitsmittel', review: false, manualDeduction: true },
			{ id: 'fahrtkosten', label: 'Fahrtkosten', review: true }
		] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: 2026, kategorien: ['gwg', 'fahrtkosten'] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: [
			{ _id: 'gwg1', datum: '2026-03-01', typ: 'einkauf', betrag: 100, beschreibung: 'Arbeitsmittel', steuerKategorie: 'gwg', steuerAbzug: 70 },
			{ _id: 'fahrt1', datum: '2026-03-01', typ: 'sonstiges', betrag: 20, beschreibung: 'Alte Fahrt', steuerKategorie: 'fahrtkosten', steuerAbzug: null }
		], pagination: { total: 2 } } });
	});
	api.put.mockResolvedValue({ data: { success: true } });
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	const edit = (name) => {
		const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent.includes(name));
		Simulate.click(row.querySelectorAll('button')[1]);
	};
	try {
		await act(async () => { root.render(<AdminGuV />); });
		await act(async () => { edit('Arbeitsmittel'); });
		expect(field('Abziehbarer Betrag').value).toBe('70');
		await act(async () => { Simulate.click(button('Speichern')); });
		expect(api.put).toHaveBeenCalledWith('/guv-rechnung/gwg1', expect.objectContaining({ steuerAbzug: 70 }));
		await act(async () => { edit('Alte Fahrt'); });
		await act(async () => { Simulate.change(field('Abziehbarer Betrag'), { target: { value: '12' } }); });
		const checkbox = document.querySelector('input[type="checkbox"]');
		expect(checkbox.checked).toBe(false);
		await act(async () => { Simulate.change(checkbox, { target: { checked: true } }); });
		await act(async () => { Simulate.click(button('Speichern')); });
		expect(api.put).toHaveBeenCalledWith('/guv-rechnung/fahrt1', expect.objectContaining({ steuerAbzug: 12 }));
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Stromkosten erfassen, anzeigen und mit geändertem Preis bearbeiten', async () => {
	let saved = null;
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [{ id: 'stromkosten', label: 'Stromkosten' }] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: 2026, kategorien: saved ? ['stromkosten'] : [] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: saved ? [saved] : [], pagination: { total: saved ? 1 : 0 } } });
	});

	const persist = (body) => {
		const values = Object.fromEntries(body.entries());
		saved = {
			_id: 'strom1', datum: values.datum, typ: 'sonstiges', betrag: 1.31, steuerKategorie: 'stromkosten',
			beschreibung: 'Vollständige Stromkosten',
			image_url: values.bild ? 'data:image/png;base64,abc' : values.bildEntfernen ? null : saved?.image_url,
			strom: { ...values, verbrauch: Number(values.verbrauch.replace(',', '.')), preis: Number(values.preis.replace(',', '.')) }
		};
		return Promise.resolve({ data: { success: true } });
	};
	api.post.mockImplementation((_url, body) => persist(body));
	api.put.mockImplementation((_url, body) => persist(body));
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		await act(async () => { Simulate.click(button('Stromkosten')); });
		for (const [label, value] of [['Gerät / Zweck', '3D-Drucker'], ['Zeitraum von', '2026-02-01'], ['Zeitraum bis', '2026-02-28']]) {
			await act(async () => { Simulate.change(field(label), { target: { value } }); });
		}
		expect(field('Zahlungs-/Belegdatum').value).toBe('2026-02-28');
		await act(async () => { Simulate.change(field('Zahlungs-/Belegdatum'), { target: { value: '2026-03-01' } }); });
		await act(async () => { Simulate.change(field('Zeitraum bis'), { target: { value: '2026-02-27' } }); });
		expect(field('Zahlungs-/Belegdatum').value).toBe('2026-03-01');
		for (const [label, value] of [['Betrieblicher Verbrauch', '4,35'], ['Strompreis', '0,30'], ['Beleg- oder Messhinweis', 'Messung Februar']]) {
			await act(async () => { Simulate.change(field(label), { target: { value } }); });
		}
		const image = new File(['bild'], 'beleg.png', { type: 'image/png' });
		await act(async () => { Simulate.change(document.querySelector('input[accept="image/jpeg,image/png,image/webp"]'), { target: { files: [image], value: '' } }); });
		expect(document.body.textContent).toContain('Neues Bild: beleg.png');
		expect(document.body.textContent).toContain('1,31');
		await act(async () => { Simulate.click(button('Speichern')); });
		const sent = api.post.mock.calls.find(([url]) => url === '/guv-rechnung/stromkosten')[1];
		expect(Object.fromEntries(sent.entries())).toEqual(expect.objectContaining({
			geraet: '3D-Drucker', verbrauch: '4,35', preis: '0,30', von: '2026-02-01', bis: '2026-02-27', datum: '2026-03-01', beleg: 'Messung Februar', bild: image
		}));
		const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent.includes('3D-Drucker'));
		expect(row.cells[0].textContent.replace(/\u00a0/g, ' ')).toContain('3D-Drucker (4,35 kWh)');
		expect(row.querySelectorAll('button')[0].disabled).toBe(false);
		await act(async () => { Simulate.click(row.querySelectorAll('button')[0]); });
		expect(document.querySelector('img[alt="Beleg"]').getAttribute('src')).toBe('data:image/png;base64,abc');
		await act(async () => { Simulate.click(button('Schließen')); });
		await act(async () => { Simulate.click(row.querySelectorAll('button')[1]); });
		expect(document.body.textContent).toContain('Gespeichertes Belegbild bleibt erhalten.');
		await act(async () => { Simulate.change(field('Zeitraum bis'), { target: { value: '2026-02-28' } }); });
		expect(field('Zahlungs-/Belegdatum').value).toBe('2026-03-01');
		expect(field('Strompreis').value).toBe('0.3');
		await act(async () => { Simulate.change(field('Strompreis'), { target: { value: '0,50' } }); });
		expect(document.body.textContent).toContain('2,18');
		await act(async () => { Simulate.click(button('Speichern')); });
		const updated = api.put.mock.calls.find(([url]) => url === '/guv-rechnung/stromkosten/strom1')[1];
		expect(Object.fromEntries(updated.entries())).toEqual(expect.objectContaining({ preis: '0,50', verbrauch: '4.35' }));
		expect(updated.has('bild')).toBe(false);
		const updatedRow = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent.includes('3D-Drucker'));
		await act(async () => { Simulate.click(updatedRow.querySelectorAll('button')[1]); });
		await act(async () => { Simulate.click(button('Bild entfernen')); });
		expect(document.body.textContent).toContain('Belegbild wird beim Speichern entfernt.');
		await act(async () => { Simulate.click(button('Speichern')); });
		expect(api.put.mock.calls[api.put.mock.calls.length - 1][1].get('bildEntfernen')).toBe('true');
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});

test('Stromverbrauch aus Betriebsstunden schätzen und beim Bearbeiten wiederherstellen', async () => {
	let saved = null;
	api.get.mockImplementation((url) => {
		if (url.endsWith('/categories')) return Promise.resolve({ data: { success: true, data: [{ id: 'stromkosten', label: 'Stromkosten' }] } });
		if (url.endsWith('/filter-options')) return Promise.resolve({ data: { success: true, data: [{ year: 2027, kategorien: saved ? ['stromkosten'] : [] }] } });
		if (url.endsWith('/annual-report')) return Promise.resolve({ data: { success: true, data: { totals: { income: 0, expenses: 0, result: 0 }, warnings: [] } } });
		if (url.endsWith('/stats')) return Promise.resolve({ data: { success: true, data: { pendingAmount: 0 } } });
		return Promise.resolve({ data: { data: saved ? [saved] : [], pagination: { total: saved ? 1 : 0 } } });
	});
	api.post.mockImplementation((_url, body) => {
		const values = Object.fromEntries(body.entries());
		saved = {
			_id: 'estimated', datum: values.datum, typ: 'sonstiges', betrag: 18, steuerKategorie: 'stromkosten',
			strom: { ...values, stunden: 300, leistung: 200, verbrauch: 60, preis: 0.3 }
		};
		return Promise.resolve({ data: { success: true } });
	});
	const container = document.createElement('div');
	document.body.appendChild(container);
	const root = createRoot(container);
	try {
		await act(async () => { root.render(<AdminGuV />); });
		await act(async () => { Simulate.click(button('Stromkosten')); });
		for (const [label, value] of [['Gerät / Zweck', 'Drucker'], ['Zeitraum von', '2026-12-01'], ['Zeitraum bis', '2027-01-02']]) {
			await act(async () => { Simulate.change(field(label), { target: { value } }); });
		}
		expect(field('Zahlungs-/Belegdatum').value).toBe('2027-01-02');
		await act(async () => { Simulate.mouseDown(field('Verbrauchsermittlung'), { button: 0 }); });
		const option = Array.from(document.querySelectorAll('[role="option"]')).find((item) => item.textContent.includes('Aus Betriebsstunden schätzen'));
		await act(async () => { Simulate.click(option); });
		for (const [label, value] of [['Betriebsstunden im Zeitraum', '300'], ['Durchschnittliche Leistung', '200'], ['Strompreis', '0,30']]) {
			await act(async () => { Simulate.change(field(label), { target: { value } }); });
		}
		expect(document.body.textContent).toContain('Geschätzter Verbrauch: 60 kWh');
		expect(document.body.textContent).toContain('18,00');
		await act(async () => { Simulate.click(button('Speichern')); });
		const sent = api.post.mock.calls[api.post.mock.calls.length - 1][1];
		expect(Object.fromEntries(sent.entries())).toEqual(expect.objectContaining({ methode: 'berechnet', stunden: '300', leistung: '200', datum: '2027-01-02' }));
		const row = Array.from(container.querySelectorAll('tbody tr')).find((item) => item.textContent.includes('Drucker'));
		expect(row.textContent).toContain('60 kWh, geschätzt');
		await act(async () => { Simulate.click(row.querySelectorAll('button')[1]); });
		expect(field('Betriebsstunden im Zeitraum').value).toBe('300');
		expect(field('Durchschnittliche Leistung').value).toBe('200');
		expect(document.body.textContent).toContain('Geschätzter Verbrauch: 60 kWh');
	} finally {
		await act(async () => { root.unmount(); });
		container.remove();
	}
});
