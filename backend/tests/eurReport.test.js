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
const GeschaeftsjahrStatus = require('../src/models/GeschaeftsjahrStatus');
const numbering = require('../src/services/belegnummern');
const { guardClosedYear } = require('../src/middleware/closedYearGuard');

// Die Datenbank wird nicht angesprochen: Jahresstatus, Schreibvorgänge und Nummernvergabe sind ersetzt.
let closedYears = [];
const bulkWrites = [];
const renumbered = [];
GeschaeftsjahrStatus.find = (filter) => ({
  select() { return this; },
  async lean() { return closedYears.filter((jahr) => filter.jahr.$in.includes(jahr)).map((jahr) => ({ jahr })); }
});
GeschaeftsjahrStatus.findOne = (filter) => ({
  async lean() { return closedYears.includes(filter.jahr) ? { jahr: filter.jahr, abgeschlossen: true, abgeschlossenAm: new Date('2026-12-31') } : null; }
});
GeschaeftsjahrStatus.findOneAndUpdate = async (filter, update) => {
  closedYears = update.$set.abgeschlossen ? [...new Set([...closedYears, filter.jahr])] : closedYears.filter((year) => year !== filter.jahr);
};
GuVRechnung.bulkWrite = async (operations) => { bulkWrites.push(...operations); };
const realRenumberYearsSafely = numbering.renumberYearsSafely;
numbering.renumberYearsSafely = async (years) => { renumbered.push(years); return []; };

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
    assert.match(workbook.getWorksheet('Prüfpunkte').getCell('A4').value, /Ausgabe A-0100/);
    const pdf = response();
    await controller.pdf({ query: { year: '2026' } }, pdf);
    assert.equal(pdf.statusCode, 200);
    const parsed = await pdfParse(new Uint8Array(pdf.body));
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

test('Prüfpunkte enthalten eine verständliche Erklärung und die ID zum betroffenen EÜR-Eintrag', () => {
  const report = buildEurReport(2026, [
    entry('datensatz-1', '2026-03-01', 100, { steuerKategorie: 'bewirtung', steuerAbzug: 110 })
  ], []);
  assert.deepEqual(report.warnings[0], {
    message: 'Ausgabe A-0001: Abziehbaren Betrag prüfen; nicht eingerechnet.',
    recordType: 'entry',
    recordId: 'datensatz-1',
    reason: 'Der abziehbare Betrag fehlt, ist ungültig oder liegt über dem Belegbetrag. Deshalb wurde dieser Beleg nicht eingerechnet.'
  });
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

test('Fahrtkosten-API speichert berechnete Werte und gleicht beim Jahreswechsel beide Jahre ab', async () => {
  const oldCreate = GuVRechnung.create;
  const oldFind = GuVRechnung.findOne;
  const current = {
    datum: new Date('2025-12-31T00:00:00.000Z'),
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
    assert.deepEqual(renumbered.at(-1), [2026, 2025]);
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
    assert.match(sheet.getCell('D2').value, /Zuhause - Lieferant; Anlass: Material/);
    assert.equal(sheet.getCell('B2').value, 'A-0001');
    assert.equal(sheet.getCell('G2').value, 12);
    assert.equal(sheet.getCell('I2').value, 'Manuell bestätigt');
    assert.match(sheet.getCell('D3').value, /3D-Drucker/);
    assert.match(sheet.getCell('D3').value, /geschätzt: 50 h x 200 W/);
    assert.equal(sheet.getCell('G3').value, 3.2);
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
  const current = { datum: new Date('2026-12-31T00:00:00.000Z'), geschaeftsjahr: 2026, set(data) { this.data = data; }, async save() { return this.data; } };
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
    assert.deepEqual(renumbered.at(-1), [2027, 2026]);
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

const response = () => ({
  statusCode: 200,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; }
});
const lean = (value) => ({ select() { return this; }, async lean() { return value; } });
const numbered = (label, value, typ = 'A') => ({ steuerlaufnummer: label, steuerlaufnummerWert: value, steuerlaufnummerTyp: typ, steuerlaufnummerJahr: 2026 });

test('Belegnummern folgen der Zeitreihenfolge und nachgereichte Belege schieben Folgenummern weiter', () => {
  const entries = [
    entry('a', '2026-10-05', 10, { createdAt: '2026-10-05T08:00:00Z' }),
    entry('b', '2026-11-01', 10, { createdAt: '2026-11-01T08:00:00Z' })
  ];
  const ids = (report) => report.expenses.map((row) => `${row.belegnummer}:${row.id}`);
  assert.deepEqual(ids(buildEurReport(2026, entries, [])), ['A-0001:a', 'A-0002:b']);
  entries.push(entry('c', '2026-10-20', 10, { createdAt: '2026-12-10T08:00:00Z' }));
  assert.deepEqual(ids(buildEurReport(2026, entries, [])), ['A-0001:a', 'A-0002:c', 'A-0003:b']);
  const report = buildEurReport(2026, [entry('same-2', '2026-05-01', 5, { createdAt: '2026-05-01T10:00:00Z' }), entry('same-1', '2026-05-01', 5, { createdAt: '2026-05-01T09:00:00Z' })], [invoice('R-7', '2026-02-01', 100)]);
  assert.deepEqual(ids(report), ['A-0001:same-1', 'A-0002:same-2']);
  assert.equal(report.income[0].belegnummer, 'E-0001');
  assert.equal(report.income[0].reference, 'R-7');
});

test('Die Nummernprüfung ändert nur abweichende Belege und entfernt Altnummern anderer Jahre', () => {
  const entries = [
    entry('a', '2026-10-05', 10, numbered('A-0001', 1)),
    entry('c', '2026-10-20', 10, { createdAt: '2026-12-10T08:00:00Z' }),
    entry('b', '2026-11-01', 10, numbered('A-0002', 2)),
    entry('verschoben', '2025-12-31', 10, numbered('A-0009', 9)),
    entry('altjahr', '2025-05-01', 10, { ...numbered('A-0001', 1), steuerlaufnummerJahr: 2025 })
  ];
  const operations = numbering.planRenumbering(2026, entries, buildEurReport(2026, entries, []));
  const changes = Object.fromEntries(operations.map((item) => [String(item.updateOne.filter._id), item.updateOne.update.$set]));
  assert.deepEqual(Object.keys(changes).sort(), ['b', 'c', 'verschoben']);
  assert.equal(changes.c.steuerlaufnummer, 'A-0002');
  assert.equal(changes.b.steuerlaufnummer, 'A-0003');
  assert.equal(changes.b.steuerlaufnummerWert, 3);
  assert.equal(changes.verschoben.steuerlaufnummer, null);
  assert.equal(changes.verschoben.steuerlaufnummerJahr, null);
});

test('Die Nummernvergabe schreibt in offenen Jahren, ist wiederholbar und lässt abgeschlossene Jahre unverändert', async () => {
  const oldGuvFind = GuVRechnung.find;
  const oldInvoiceFind = Invoice.find;
  const entries = [entry('a', '2026-03-01', 10), entry('b', '2026-04-01', 10)];
  GuVRechnung.find = () => lean(entries);
  Invoice.find = () => lean([]);
  try {
    bulkWrites.length = 0;
    closedYears = [];
    assert.equal((await numbering.renumberYear(2026)).updated, 2);
    assert.equal(bulkWrites.length, 2);
    entries[0] = { ...entries[0], ...numbered('A-0001', 1) };
    entries[1] = { ...entries[1], ...numbered('A-0002', 2) };
    bulkWrites.length = 0;
    assert.equal((await numbering.renumberYear(2026)).updated, 0);
    assert.equal(bulkWrites.length, 0);
    entries.push(entry('nachtrag', '2026-03-15', 10, { createdAt: '2026-12-01T00:00:00Z' }));
    assert.equal((await numbering.renumberYear(2026)).updated, 2);
    closedYears = [2026];
    bulkWrites.length = 0;
    const closed = await numbering.renumberYear(2026);
    assert.equal(closed.closed, true);
    assert.equal(bulkWrites.length, 0);
  } finally {
    closedYears = [];
    GuVRechnung.find = oldGuvFind;
    Invoice.find = oldInvoiceFind;
  }
});

test('Der Abgleich lädt alle gespeicherten Nummernfelder, damit unveränderte Belege nicht neu geschrieben werden', async () => {
  const oldGuvFind = GuVRechnung.find;
  const oldInvoiceFind = Invoice.find;
  let selected = '';
  GuVRechnung.find = () => ({ select(fields) { selected = fields; return this; }, async lean() { return []; } });
  Invoice.find = () => lean([]);
  try {
    await numbering.loadYearData(2026);
    for (const field of ['steuerlaufnummer', 'steuerlaufnummerWert', 'steuerlaufnummerTyp', 'steuerlaufnummerJahr', 'createdAt']) {
      assert.ok(selected.split(' ').includes(field), `${field} fehlt`);
    }
  } finally {
    GuVRechnung.find = oldGuvFind;
    Invoice.find = oldInvoiceFind;
  }
});

test('Abgeschlossene Geschäftsjahre sperren Erfassen, Ändern und Löschen von EÜR-Einträgen', async () => {
  const oldFindById = GuVRechnung.findById;
  const oldDelete = GuVRechnung.findByIdAndDelete;
  let deleted = 0;
  GuVRechnung.findById = () => lean({ datum: new Date('2026-05-01T00:00:00.000Z'), betrag: 5 });
  GuVRechnung.findByIdAndDelete = async () => { deleted += 1; return { _id: 'x' }; };
  closedYears = [2026];
  const before = renumbered.length;
  try {
    const created = response();
    await guvController.createGuVRechnung({ body: { datum: '2026-12-01', typ: 'einkauf', beschreibung: 'Test', betrag: 5 } }, created);
    assert.equal(created.statusCode, 423);
    assert.equal(created.body.code, 'YEAR_CLOSED');
    const updated = response();
    await guvController.updateGuVRechnung({ params: { id: 'x' }, body: { beschreibung: 'neu' } }, updated);
    assert.equal(updated.statusCode, 423);
    const moved = response();
    await guvController.updateGuVRechnung({ params: { id: 'x' }, body: { datum: '2027-01-02' } }, moved);
    assert.equal(moved.statusCode, 423);
    const removed = response();
    await guvController.deleteGuVRechnung({ params: { id: 'x' } }, removed);
    assert.equal(removed.statusCode, 423);
    assert.equal(deleted, 0);
    const sequence = response();
    await guvController.generateSteuerlaufnummern({ body: { geschaeftsjahr: 2026 } }, sequence);
    assert.equal(sequence.statusCode, 423);
    assert.equal(renumbered.length, before);
    closedYears = [];
    const reopened = response();
    await guvController.deleteGuVRechnung({ params: { id: 'x' } }, reopened);
    assert.equal(reopened.statusCode, 200);
    assert.equal(deleted, 1);
    assert.deepEqual(renumbered.at(-1), [2026]);
  } finally {
    closedYears = [];
    GuVRechnung.findById = oldFindById;
    GuVRechnung.findByIdAndDelete = oldDelete;
  }
});

test('Geschäftsjahr schließen und öffnen erfordert Bestätigung und nummeriert vor dem Schließen neu', async () => {
  const oldGuvFind = GuVRechnung.find;
  const oldInvoiceFind = Invoice.find;
  GuVRechnung.find = () => lean([entry('a', '2026-03-01', 10)]);
  Invoice.find = () => lean([]);
  closedYears = [];
  bulkWrites.length = 0;
  try {
    const unconfirmed = response();
    await controller.setYearStatus({ body: { year: 2026, closed: true } }, unconfirmed);
    assert.equal(unconfirmed.statusCode, 400);
    assert.deepEqual(closedYears, []);
    const invalid = response();
    await controller.setYearStatus({ body: { year: 2026, closed: 'ja', confirm: true } }, invalid);
    assert.equal(invalid.statusCode, 400);
    const closing = response();
    await controller.setYearStatus({ body: { year: 2026, closed: true, confirm: true }, user: { email: 'admin@example.test' } }, closing);
    assert.equal(closing.body.data.closed, true);
    assert.equal(bulkWrites.length, 1);
    const status = response();
    await controller.yearStatus({ query: { year: '2026' } }, status);
    assert.equal(status.body.data.closed, true);
    const reopening = response();
    await controller.setYearStatus({ body: { year: 2026, closed: false, confirm: true } }, reopening);
    assert.equal(reopening.body.data.closed, false);
  } finally {
    closedYears = [];
    GuVRechnung.find = oldGuvFind;
    Invoice.find = oldInvoiceFind;
  }
});

test('Rechnungen bezahlter Einnahmen aus abgeschlossenen Jahren sind gesperrt, spätere Zahlungen bleiben möglich', async () => {
  const oldFindById = Invoice.findById;
  const id = '507f1f77bcf86cd799439011';
  const thisYear = new Date().getUTCFullYear();
  const run = async (request) => {
    const res = response();
    let passed = false;
    await guardClosedYear(request, res, () => { passed = true; });
    return { passed, res };
  };
  try {
    closedYears = [2026, thisYear];
    Invoice.findById = () => lean({ status: 'paid', payment: { status: 'paid', paidDate: new Date('2026-03-01T00:00:00Z') }, dates: { invoiceDate: new Date('2026-02-01T00:00:00Z') } });
    let result = await run({ method: 'PUT', params: { id }, body: { notes: 'x' } });
    assert.equal(result.passed, false);
    assert.equal(result.res.statusCode, 423);
    Invoice.findById = () => lean({ status: 'sent', payment: { status: 'pending' }, dates: { invoiceDate: new Date('2026-02-01T00:00:00Z') } });
    result = await run({ method: 'PATCH', params: { id }, body: { status: 'paid', paidDate: '2027-01-05' } });
    assert.equal(result.passed, true);
    result = await run({ method: 'PATCH', params: { id }, body: { status: 'paid', paidDate: '2026-12-30' } });
    assert.equal(result.res.statusCode, 423);
    result = await run({ method: 'POST', params: {}, body: {} });
    assert.equal(result.res.statusCode, 423);
    closedYears = [];
    assert.equal((await run({ method: 'POST', params: {}, body: {} })).passed, true);
  } finally {
    closedYears = [];
    Invoice.findById = oldFindById;
  }
});

test.after(() => { numbering.renumberYearsSafely = realRenumberYearsSafely; });
