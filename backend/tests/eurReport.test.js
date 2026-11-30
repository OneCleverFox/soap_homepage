const test = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const pdfParse = require('pdf-parse');
const { buildEurReport } = require('../src/services/eurReport');
const GuVRechnung = require('../src/models/GuVRechnung');
const Invoice = require('../src/models/Invoice');
const controller = require('../src/controllers/eurReportController');
const guvController = require('../src/controllers/guvController');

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
    entry('gift', '2026-03-01', 50, { steuerKategorie: 'geschenke' }),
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
    entry(`Ausgabe-${i}`, '2026-01-01', 10, i === 99 ? { steuerKategorie: 'geschenke' } : {}));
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
