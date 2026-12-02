const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const pdfParse = require('pdf-parse');
const { buildEurReport } = require('../src/services/eurReport');
const GuVRechnung = require('../src/models/GuVRechnung');
const Invoice = require('../src/models/Invoice');
const controller = require('../src/controllers/eurReportController');
const guvController = require('../src/controllers/guvController');
const fahrtkostenController = require('../src/controllers/fahrtkostenController');
const { prepareFahrtkosten } = require('../src/services/fahrtkosten');
const { prepareStromkosten } = require('../src/services/stromkosten');
const stromkostenController = require('../src/controllers/stromkostenController');
const { categoryFilter, buildFilterOptions } = require('../src/services/eurFilters');

const invoice = (id, date, total, extra = {}) => ({
  _id: id, invoiceNumber: id, dates: { invoiceDate: date }, status: 'paid',
  payment: { status: 'paid', paidDate: date, paidAmount: total },
  amounts: { total }, customer: { customerData: { company: 'Kunde' } }, ...extra
});
const entry = (id, date, amount, extra = {}) => ({
  _id: id, datum: date, typ: 'einkauf', betrag: amount, beschreibung: id, ...extra
});

test('Jahresgrenze, bezahlte Einnahmen und vorbelegte Rohstoffe', () => {
  const report = buildEurReport(2026, [
    entry('a', '2026-03-01', 12.34),
    entry('b', '2025-12-31', 99),
    entry('c', '2026-04-01', 20, { steuerKategorie: 'bewirtung', steuerAbzug: 14 })
  ], [
    invoice('rechnung', '2026-06-01', 100),
    invoice('markt', '2026-07-01', 25, { source: 'market' }),
    invoice('spaeter', '2026-12-31', 40, { payment: { status: 'paid', paidDate: '2027-01-02', paidAmount: 40 } }),
    invoice('offen', '2026-08-01', 70, { status: 'sent', payment: { status: 'pending', paidAmount: 0 } })
  ]);
  assert.deepEqual(report.totals, { income: 125, expenses: 26.34, result: 98.66 });
  assert.equal(report.categoryTotals.find((item) => item.id === 'rohstoffe').amount, 12.34);
  assert.equal(report.income.find((row) => row.id === 'markt').source, 'Marktbeleg');
});

test('Dubletten, ungeprüfte Einnahmen und Sonderfälle führen nicht zu einem endgültigen Ergebnis', () => {
  const report = buildEurReport(2026, [
    entry('linked', '2026-02-01', 100, { typ: 'einnahme', referenznummer: 'R1', einnahmeZahlstatus: 'bezahlt' }),
    entry('maybe', '2026-02-01', 100, { typ: 'einnahme', einnahmeZahlstatus: 'bezahlt' }),
    entry('confirmed', '2026-02-01', 100, { typ: 'einnahme', einnahmeZahlstatus: 'bezahlt', einnahmeEigenstaendig: true }),
    entry('unknown', '2026-03-01', 5, { typ: 'einnahme' }),
    entry('fahrt', '2026-03-01', 50, { steuerKategorie: 'fahrtkosten' }),
    entry('zero', '2026-03-01', 10, { steuerKategorie: 'bewirtung', steuerAbzug: 0 })
  ], [invoice('R1', '2026-02-01', 100)]);
  assert.equal(report.totals.income, 200);
  assert.equal(report.totals.expenses, 0);
  assert.equal(report.totals.result, null);
  assert.equal(report.income.find((row) => row.id === 'linked').included, false);
  assert.equal(report.expenses.find((row) => row.id === 'zero').included, true);
  assert.equal(report.warnings.length, 3);
});

test('Teilzahlungen, Storno und ungültige Daten werden kenntlich gemacht', () => {
  const report = buildEurReport(2026, [
    entry('ungueltig', null, 10),
    entry('keinbetrag', '2026-05-01', null)
  ], [
    invoice('teil', '2026-03-01', 100, { payment: { status: 'paid', paidDate: '2026-03-01', paidAmount: 40 } }),
    invoice('storno', '2026-04-01', 20, { status: 'cancelled' }),
    invoice('fehlbetrag', '2026-04-01', null)
  ]);
  assert.equal(report.totals.income, 40);
  assert.equal(report.totals.result, null);
  assert.equal(report.warnings.length, 5);
  assert.equal(report.income.find((row) => row.id === 'fehlbetrag').amount, null);
});

test('Excel und mehrseitiges PDF enthalten Einzelpositionen und Prüfpunkte', async () => {
  const oldGuvFind = GuVRechnung.find;
  const oldInvoiceFind = Invoice.find;
  const entries = Array.from({ length: 100 }, (_, i) =>
    entry(`Ausgabe-${i}`, '2026-01-01', 10, i === 99 ? { steuerKategorie: 'fahrtkosten' } : {}));
  const query = (data) => ({ select() { return this; }, async lean() { return data; } });
  GuVRechnung.find = () => query(entries);
  Invoice.find = () => query([invoice('R1', '2026-02-01', 100)]);
  const response = () => ({
    statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this; },
    set(key, value) { this.headers[key] = value; return this; },
    attachment(name) { this.filename = name; return this; },
    send(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; }
  });
  try {
    const excel = response();
    await controller.excel({ query: { year: '2026' } }, excel);
    assert.equal(excel.statusCode, 200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(excel.body);
    assert.equal(workbook.getWorksheet('Übersicht').getCell('B3').value, 100);
    assert.equal(workbook.getWorksheet('Übersicht').getCell('B4').value, 990);
    assert.equal(workbook.getWorksheet('Ausgaben').rowCount, 101);
    assert.match(workbook.getWorksheet('Prüfpunkte').getCell('A4').value, /Ausgabe-99/);
    const pdf = response();
    await controller.pdf({ query: { year: '2026' } }, pdf);
    assert.equal(pdf.statusCode, 200);
    const parsed = await pdfParse(pdf.body);
    assert.ok(parsed.numpages > 1);
    assert.match(parsed.text, /Ausgabe-99/);
    assert.match(parsed.text, /Prüfpunkte/);
  } finally {
    GuVRechnung.find = oldGuvFind;
    Invoice.find = oldInvoiceFind;
  }
});

test('Teilaktualisierung darf gespeicherten Abzug nicht über den Betrag setzen', async () => {
  const oldFind = GuVRechnung.findById;
  GuVRechnung.findById = () => ({ select() { return this; }, async lean() { return { betrag: 100, steuerAbzug: 70 }; } });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await guvController.updateGuVRechnung({ params: { id: 'a' }, body: { betrag: 60 } }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /abziehbare Betrag/);
  } finally {
    GuVRechnung.findById = oldFind;
  }
});

test('Fahrtkosten werden auf Cent gerundet und nur nach Bestätigung berücksichtigt', () => {
  const data = { datum: '2026-03-01', start: 'Zuhause', ziel: 'Lieferant', anlass: 'Material abholen', kilometer: '4,35', bestaetigt: false };
  const unconfirmed = prepareFahrtkosten(data);
  assert.equal(unconfirmed.betrag, 1.31);
  assert.equal(unconfirmed.steuerAbzug, null);
  const confirmed = prepareFahrtkosten({ ...data, bestaetigt: true });
  assert.equal(confirmed.steuerAbzug, 1.31);
  assert.equal(confirmed.fahrt.kilometer, 4.35);
  const report = buildEurReport(2026, [
    { ...confirmed, _id: 'fahrt' },
    { ...unconfirmed, _id: 'offen' }
  ], []);
  assert.equal(report.totals.expenses, 1.31);
  assert.equal(report.categoryTotals.find((item) => item.id === 'fahrtkosten').pending, 1);
  assert.equal(report.expenses.find((item) => item.id === 'fahrt').source, 'Fahrtkosten');
  assert.match(report.expenses[0].description, /Lieferant/);
  assert.equal(report.totals.result, null);
});

test('Ungeprüfte Sonderausgaben zählen voll, gespeicherte Teilabzüge bleiben erhalten', () => {
  const report = buildEurReport(2026, [
    entry('A-0025', '2026-03-01', 100, { steuerKategorie: 'gwg' }),
    entry('teil', '2026-03-02', 80, { steuerKategorie: 'bewirtung', steuerAbzug: 56 }),
    entry('null', '2026-03-03', 20, { steuerKategorie: 'geschenke', steuerAbzug: 0 }),
    entry('afa', '2026-03-04', 25, { steuerKategorie: 'afa' })
  ], []);
  assert.equal(report.totals.expenses, 181);
  assert.equal(report.totals.result, -181);
  assert.equal(report.expenses.find((item) => item.id === 'A-0025').deductible, 100);
  assert.equal(report.expenses.find((item) => item.id === 'teil').deductible, 56);
  assert.equal(report.expenses.find((item) => item.id === 'null').deductible, 0);
  assert.deepEqual(report.warnings, []);
});

test('Fahrtkosten lehnen ungültige Daten und unvollständige Angaben ab', () => {
  const data = { datum: '2026-03-01', start: 'A', ziel: 'B', anlass: 'Termin', kilometer: '10', bestaetigt: true };
  for (const change of [
    { datum: '2026-02-30' }, { start: '  ' }, { kilometer: '0' },
    { kilometer: '1abc' }, { kilometer: '0,01' }, { kilometer: '1,234' },
    { bestaetigt: 'true' }
  ]) {
    assert.throws(() => prepareFahrtkosten({ ...data, ...change }));
  }
});

test('Fahrtkosten-API speichert berechnete Werte und Jahreswechsel verwirft alte Laufnummer', async () => {
  const oldCreate = GuVRechnung.create;
  const oldFind = GuVRechnung.findOne;
  const current = {
    geschaeftsjahr: 2025,
    set(data) { this.data = data; },
    async save() { return this.data; }
  };
  GuVRechnung.create = async (data) => data;
  GuVRechnung.findOne = async () => current;
  const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
  const body = { datum: '2026-05-01', start: 'A', ziel: 'B', anlass: 'Termin', kilometer: '40', bestaetigt: true, betrag: 999 };
  try {
    const created = response();
    await fahrtkostenController.create({ body, user: {} }, created);
    assert.equal(created.code, 201);
    assert.equal(created.body.data.betrag, 12);
    const updated = response();
    await fahrtkostenController.update({ body: { ...body, bestaetigt: false }, params: { id: '507f1f77bcf86cd799439011' } }, updated);
    assert.equal(updated.code, 200);
    assert.equal(updated.body.data.steuerAbzug, null);
    assert.equal(updated.body.data.steuerlaufnummer, null);
    const invalid = response();
    await fahrtkostenController.create({ body: { ...body, kilometer: '-1' } }, invalid);
    assert.equal(invalid.code, 400);
  } finally {
    GuVRechnung.create = oldCreate;
    GuVRechnung.findOne = oldFind;
  }
});

test('Fahrtkosten und geschätzte Stromkosten erscheinen mit Einzelangaben in Excel und PDF', async () => {
  const oldGuvFind = GuVRechnung.find;
  const oldInvoiceFind = Invoice.find;
  const trip = prepareFahrtkosten({ datum: '2026-03-01', start: 'Zuhause', ziel: 'Lieferant', anlass: 'Material', kilometer: '40', bestaetigt: true });
  const power = prepareStromkosten({ datum: '2026-03-02', von: '2026-02-01', bis: '2026-02-28', geraet: '3D-Drucker', methode: 'berechnet', stunden: '50', leistung: '200', preis: '0,32' });
  const query = (data) => ({ select() { return this; }, async lean() { return data; } });
  GuVRechnung.find = () => query([{ ...trip, _id: 'fahrt' }, { ...power, _id: 'strom' }]);
  Invoice.find = () => query([]);
  const response = () => ({
    status(code) { this.code = code; return this; },
    set() { return this; }, attachment() { return this; },
    send(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; }
  });
  try {
    const excel = response();
    await controller.excel({ query: { year: '2026' } }, excel);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(excel.body);
    const sheet = workbook.getWorksheet('Ausgaben');
    assert.match(sheet.getCell('C2').value, /Zuhause - Lieferant; Anlass: Material/);
    assert.equal(sheet.getCell('F2').value, 12);
    assert.equal(sheet.getCell('H2').value, 'Manuell bestätigt');
    assert.match(sheet.getCell('C3').value, /3D-Drucker/);
    assert.match(sheet.getCell('C3').value, /geschätzt: 50 h x 200 W/);
    assert.equal(sheet.getCell('F3').value, 3.2);
    const pdf = response();
    await controller.pdf({ query: { year: '2026' } }, pdf);
    const parsed = await pdfParse(new Uint8Array(pdf.body));
    assert.match(parsed.text, /Zuhause - Lieferant; Anlass: Material/);
    assert.match(parsed.text, /12,00 EUR/);
    assert.match(parsed.text, /3D-Drucker/);
    assert.match(parsed.text, /geschätzt: 50 h x 200 W/);
  } finally {
    GuVRechnung.find = oldGuvFind;
    Invoice.find = oldInvoiceFind;
  }
});

test('Stromkosten berechnen und speichern Verbrauch, frei wählbaren Preis und Zahlungsjahr', () => {
  const form = { datum: '2027-01-02', von: '2026-12-01', bis: '2026-12-31', geraet: '  3D-Drucker  ', verbrauch: '4,35', preis: '0,30', beleg: 'Messung' };
  const power = prepareStromkosten(form);
  assert.equal(power.betrag, 1.31);
  assert.equal(power.geschaeftsjahr, 2027);
  assert.equal(power.strom.geraet, '3D-Drucker');
  assert.equal(power.strom.verbrauch, 4.35);
  assert.equal(power.strom.preis, 0.3);
  assert.equal(new GuVRechnung(power).validateSync(), undefined);
  const report = buildEurReport(2027, [{ ...power, _id: 'strom' }], []);
  assert.equal(report.totals.expenses, 1.31);
  assert.equal(report.categoryTotals.find((item) => item.id === 'stromkosten').amount, 1.31);
  assert.equal(report.expenses[0].source, 'Stromkosten');
  assert.equal(buildEurReport(2026, [{ ...power, _id: 'strom' }], []).totals.expenses, 0);
  for (const change of [
    { von: '2026-02-30' }, { von: '2027-01-01' }, { geraet: '  ' }, { verbrauch: '0' },
    { verbrauch: '1abc' }, { preis: '-0,3' }, { preis: '0,1234567' }, { preis: '0,000001' },
    { beleg: 123 }
  ]) assert.throws(() => prepareStromkosten({ ...form, ...change }));
});

test('Stromkosten-API berechnet Werte serverseitig und erhält Daten beim Bearbeiten', async () => {
  const oldCreate = GuVRechnung.create;
  const oldFind = GuVRechnung.findOne;
  const current = { geschaeftsjahr: 2026, set(data) { this.data = data; }, async save() { return this.data; } };
  GuVRechnung.create = async (data) => data;
  GuVRechnung.findOne = async (filter) => {
    assert.deepEqual(filter.strom, { $ne: null });
    return current;
  };
  const response = () => ({ status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
  const body = { datum: '2027-01-01', von: '2026-12-01', bis: '2026-12-31', geraet: 'Drucker', verbrauch: '100', preis: '0,25', beleg: '', betrag: 999 };
  try {
    const created = response();
    await stromkostenController.create({ body, user: {} }, created);
    assert.equal(created.code, 201);
    assert.equal(created.body.data.betrag, 25);
    const updated = response();
    await stromkostenController.update({ body: { ...body, preis: '0,35' }, params: { id: '507f1f77bcf86cd799439011' } }, updated);
    assert.equal(updated.code, 200);
    assert.equal(updated.body.data.betrag, 35);
    assert.equal(updated.body.data.steuerlaufnummer, null);
    const invalid = response();
    await stromkostenController.create({ body: { ...body, verbrauch: '-1' } }, invalid);
    assert.equal(invalid.code, 400);
  } finally {
    GuVRechnung.create = oldCreate;
    GuVRechnung.findOne = oldFind;
  }
});

test('Stromverbrauch aus Betriebsstunden wird serverseitig geschätzt und auf vier Stellen gerundet', () => {
  const form = { datum: '2027-01-02', von: '2026-12-01', bis: '2026-12-31', geraet: '3D-Drucker', methode: 'berechnet', stunden: '300', leistung: '200', verbrauch: '999', preis: '0,30' };
  const power = prepareStromkosten(form);
  assert.equal(power.strom.verbrauch, 60);
  assert.equal(power.betrag, 18);
  assert.equal(power.geschaeftsjahr, 2027);
  assert.equal(power.strom.stunden, 300);
  assert.equal(power.strom.leistung, 200);
  assert.equal(new GuVRechnung(power).validateSync(), undefined);
  assert.match(buildEurReport(2027, [{ ...power, _id: 'strom' }], []).expenses[0].description, /geschätzt: 300 h x 200 W/);
  const rounded = prepareStromkosten({ ...form, stunden: '1', leistung: '0,15', preis: '100' });
  assert.equal(rounded.strom.verbrauch, 0.0002);
  assert.equal(rounded.betrag, 0.02);
  for (const change of [
    { stunden: '0' }, { stunden: '-1' }, { stunden: '1,001' }, { leistung: '0' },
    { leistung: '1,001' }, { stunden: '0,01', leistung: '0,01' },
    { stunden: '999999', leistung: '99999' }, { methode: 'unbekannt' }
  ]) assert.throws(() => prepareStromkosten({ ...form, ...change }));
  const direct = prepareStromkosten({ ...form, methode: 'messung', verbrauch: '4,35' });
  assert.equal(direct.strom.verbrauch, 4.35);
  assert.equal(direct.strom.stunden, null);
});

test('Strombeleg-Upload erstellt, erhält, ersetzt und entfernt Bilder und lehnt ungültige Dateien ab', async () => {
  const express = require('express');
  const upload = require('../src/middleware/stromBelegUpload');
  const oldCreate = GuVRechnung.create;
  const oldFind = GuVRechnung.findOne;
  let current;
  GuVRechnung.create = async (data) => {
    current = { ...data, _id: '507f1f77bcf86cd799439011', set(update) { Object.assign(this, update); }, async save() { return this; } };
    return current;
  };
  GuVRechnung.findOne = async () => current;
  const app = express();
  app.use(express.json());
  app.post('/strom', upload, stromkostenController.create);
  app.put('/strom/:id', upload, stromkostenController.update);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  const url = `http://127.0.0.1:${server.address().port}/strom`;
  const base = { datum: '2027-01-02', von: '2026-12-01', bis: '2026-12-31', geraet: 'Drucker', methode: 'berechnet', stunden: '300', leistung: '200', preis: '0,30' };
  const form = (file, extra = {}) => {
    const data = new FormData();
    Object.entries({ ...base, ...extra }).forEach(([key, value]) => data.append(key, value));
    if (file) data.append('bild', file, 'beleg');
    return data;
  };
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const jpeg = Buffer.from([255, 216, 255, 1]);
  try {
    let response = await fetch(url, { method: 'POST', body: form(new Blob([png], { type: 'image/png' })) });
    assert.equal(response.status, 201);
    let result = await response.json();
    assert.equal(result.data.image_url, `data:image/png;base64,${png.toString('base64')}`);
    assert.equal(result.data.strom.verbrauch, 60);
    assert.equal(result.data.geschaeftsjahr, 2027);
    const editUrl = `${url}/${current._id}`;
    response = await fetch(editUrl, { method: 'PUT', body: form(null, { preis: '0,35' }) });
    assert.equal(response.status, 200);
    result = await response.json();
    assert.equal(result.data.image_url, `data:image/png;base64,${png.toString('base64')}`);
    assert.equal(result.data.betrag, 21);
    response = await fetch(editUrl, { method: 'PUT', body: form(new Blob([jpeg], { type: 'image/jpeg' })) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.image_url, `data:image/jpeg;base64,${jpeg.toString('base64')}`);
    response = await fetch(editUrl, { method: 'PUT', body: form(null, { bildEntfernen: 'true' }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.image_url, null);
    for (const file of [
      new Blob([png], { type: 'image/svg+xml' }),
      new Blob(['not an image'], { type: 'image/png' }),
      new Blob([png, Buffer.alloc(5 * 1024 * 1024)], { type: 'image/png' })
    ]) {
      response = await fetch(editUrl, { method: 'PUT', body: form(file) });
      assert.equal(response.status, 400);
      assert.ok((await response.json()).message);
    }
    response = await fetch(editUrl, { method: 'PUT', body: form(new Blob([png], { type: 'image/png' }), { bildEntfernen: 'true' }) });
    assert.equal(response.status, 400);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    GuVRechnung.create = oldCreate;
    GuVRechnung.findOne = oldFind;
  }
});

test('Allgemeine EÜR-Bearbeitung darf Fahrt- und Stromkosten nicht verändern', async () => {
  const oldFind = GuVRechnung.findById;
  GuVRechnung.findById = () => ({ select() { return this; }, async lean() { return { betrag: 12, steuerAbzug: 12, fahrt: { kilometer: 40 } }; } });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await guvController.updateGuVRechnung({ params: { id: 'a' }, body: { betrag: 5 } }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /Fahrtkostenformular/);
    GuVRechnung.findById = () => ({ select() { return this; }, async lean() { return { betrag: 12, steuerAbzug: null, strom: { verbrauch: 40 } }; } });
    await guvController.updateGuVRechnung({ params: { id: 'a' }, body: { betrag: 5 } }, res);
    assert.equal(res.code, 400);
    assert.match(res.body.message, /Stromkostenformular/);
  } finally {
    GuVRechnung.findById = oldFind;
  }
});

test('Filterjahre und Kategorien stammen aus allen vorhandenen Einträgen und Rechnungsdaten', () => {
  const options = buildFilterOptions([
    { _id: { year: 2025, typ: 'einkauf', category: null } },
    { _id: { year: 2026, typ: 'sonstiges', category: 'fahrtkosten' } },
    { _id: { year: 2026, typ: 'einnahme', category: 'rohstoffe' } },
    { _id: { year: 2026, typ: 'material', category: 'altwert' } },
    { _id: { year: null, typ: 'einkauf', category: 'rohstoffe' } }
  ], [{ _id: { invoiceYear: 2024, paidYear: 2027 } }]);
  assert.deepEqual(options, [
    { year: 2027, kategorien: [] },
    { year: 2026, kategorien: ['fahrtkosten', 'einnahme', 'unbekannt'] },
    { year: 2025, kategorien: ['rohstoffe'] },
    { year: 2024, kategorien: [] }
  ]);
  assert.deepEqual(categoryFilter('einnahme'), { typ: 'einnahme' });
  assert.deepEqual(categoryFilter('fahrtkosten'), { typ: { $ne: 'einnahme' }, steuerKategorie: 'fahrtkosten' });
  assert.deepEqual(categoryFilter('stromkosten'), { typ: { $ne: 'einnahme' }, steuerKategorie: 'stromkosten' });
  assert.deepEqual(categoryFilter('rohstoffe').steuerKategorie.$in, ['rohstoffe', null, '']);
  assert.equal(categoryFilter('nicht-erlaubt'), null);
});

test('Filteroptionen laden aggregierte Einträge und Rechnungen', async () => {
  const oldGuvAggregate = GuVRechnung.aggregate;
  const oldInvoiceAggregate = Invoice.aggregate;
  GuVRechnung.aggregate = async () => [{ _id: { year: 2026, typ: 'sonstiges', category: 'fahrtkosten' } }];
  Invoice.aggregate = async () => [{ _id: { invoiceYear: 2025, paidYear: 2027 } }];
  const res = { json(body) { this.body = body; return this; } };
  try {
    await controller.filterOptions({}, res);
    assert.deepEqual(res.body.data, [
      { year: 2027, kategorien: [] }, { year: 2026, kategorien: ['fahrtkosten'] }, { year: 2025, kategorien: [] }
    ]);
  } finally {
    GuVRechnung.aggregate = oldGuvAggregate;
    Invoice.aggregate = oldInvoiceAggregate;
  }
});
