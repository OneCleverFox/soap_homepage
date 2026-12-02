const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const GuVRechnung = require('../models/GuVRechnung');
const Invoice = require('../models/Invoice');
const categories = require('../services/eurCategories');
const { buildEurReport } = require('../services/eurReport');
const { buildFilterOptions } = require('../services/eurFilters');

async function loadReport(req) {
  const year = Number(req.query.year);
  if (!/^\d{4}$/.test(String(req.query.year || '')) || year < 2000 || year > 2100) {
    const error = new Error('Bitte ein gültiges Geschäftsjahr zwischen 2000 und 2100 angeben.');
    error.status = 400;
    throw error;
  }
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const [entries, invoices] = await Promise.all([
    GuVRechnung.find({ $or: [{ datum: { $gte: start, $lt: end } }, { geschaeftsjahr: year }, { datum: null, geschaeftsjahr: null }] })
      .select('datum typ betrag beschreibung referenznummer steuerlaufnummer steuerKategorie steuerAbzug einnahmeZahlstatus einnahmeEigenstaendig invoiceId fahrt strom').lean(),
    Invoice.find({}).select('invoiceNumber dates.invoiceDate status payment amounts.total customer.customerData.company customer.customerData.firstName customer.customerData.lastName source').lean()
  ]);
  return buildEurReport(year, entries, invoices);
}

function failure(res, error) {
  console.error('EÜR-Jahresbericht fehlgeschlagen:', error);
  res.status(error.status || 500).json({ success: false, message: error.status ? error.message : 'EÜR-Jahresbericht konnte nicht erstellt werden.' });
}

exports.categories = (_req, res) => res.json({ success: true, data: categories });

exports.filterOptions = async (_req, res) => {
  try {
    const yearOf = (path) => ({ $cond: [{ $eq: [{ $type: path }, 'date'] }, { $year: path }, null] });
    const [entries, invoices] = await Promise.all([
      GuVRechnung.aggregate([{ $group: { _id: { year: '$geschaeftsjahr', typ: '$typ', category: '$steuerKategorie' } } }]),
      Invoice.aggregate([
        { $project: { invoiceYear: yearOf('$dates.invoiceDate'), paidYear: yearOf('$payment.paidDate') } },
        { $group: { _id: { invoiceYear: '$invoiceYear', paidYear: '$paidYear' } } }
      ])
    ]);
    res.json({ success: true, data: buildFilterOptions(entries, invoices) });
  } catch (error) {
    console.error('EÜR-Filter konnten nicht geladen werden:', error);
    res.status(500).json({ success: false, message: 'EÜR-Filter konnten nicht geladen werden.' });
  }
};

exports.preview = async (req, res) => {
  try {
    res.json({ success: true, data: await loadReport(req) });
  } catch (error) {
    failure(res, error);
  }
};

exports.excel = async (req, res) => {
  try {
    const report = await loadReport(req);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Glücksmomente';
    const summary = workbook.addWorksheet('Übersicht');
    summary.columns = [{ width: 52 }, { width: 22 }, { width: 28 }];
    summary.addRow([`EÜR-Vorbereitung ${report.year}`]);
    summary.addRow(['Keine Steuererklärung; steuerliche Zuordnung und Vollständigkeit prüfen.']);
    summary.addRow(['Einnahmen berücksichtigt', report.totals.income]);
    summary.addRow(['Ausgaben abziehbar und berücksichtigt', report.totals.expenses]);
    summary.addRow(['Gewinn / Verlust', report.totals.result === null ? 'Offene Prüfpunkte' : report.totals.result]);
    summary.addRow([]);
    summary.addRow(['Ausgabenkategorie', 'Abziehbar EUR', 'ELSTER-Zeile 2026 (prüfen)']);
    report.categoryTotals.forEach((item) => summary.addRow([item.label, item.amount, item.line]));
    summary.getRow(1).font = { bold: true, size: 15 };
    summary.getRow(7).font = { bold: true };
    summary.getColumn(2).numFmt = '#,##0.00';

    const income = workbook.addWorksheet('Einnahmen');
    income.columns = [
      { header: 'Zahlungsdatum', key: 'date', width: 16 },
      { header: 'Belegnummer', key: 'reference', width: 22 },
      { header: 'Kunde / Beschreibung', key: 'description', width: 40 },
      { header: 'Quelle', key: 'source', width: 23 },
      { header: 'Betrag EUR', key: 'amount', width: 16 },
      { header: 'Berücksichtigt', key: 'included', width: 16 },
      { header: 'Status', key: 'status', width: 35 },
      { header: 'Datensatz-ID', key: 'id', width: 28 }
    ];
    report.income.forEach((row) => income.addRow({ ...row, included: row.included ? 'Ja' : 'Nein' }));
    income.getColumn('amount').numFmt = '#,##0.00';
    const expenses = workbook.addWorksheet('Ausgaben');
    expenses.columns = [
      { header: 'Zahlungsdatum', key: 'date', width: 16 },
      { header: 'Belegnummer', key: 'reference', width: 22 },
      { header: 'Beschreibung', key: 'description', width: 40 },
      { header: 'Kategorie', key: 'category', width: 36 },
      { header: 'Belegbetrag EUR', key: 'amount', width: 18 },
      { header: 'Abziehbar EUR', key: 'deductible', width: 18 },
      { header: 'ELSTER-Zeile 2026 (prüfen)', key: 'line', width: 25 },
      { header: 'Status', key: 'status', width: 34 },
      { header: 'Datensatz-ID', key: 'id', width: 28 }
    ];
    report.expenses.forEach((row) => expenses.addRow(row));
    expenses.getColumn('amount').numFmt = '#,##0.00';
    expenses.getColumn('deductible').numFmt = '#,##0.00';
    const checks = workbook.addWorksheet('Prüfpunkte');
    checks.columns = [{ width: 110 }];
    checks.addRow(['Die Daten sind eine Vorbereitung. Kategorien, Datumsangaben und steuerliche Abzüge prüfen.']);
    checks.addRow(['Bestehende Ausgaben ohne Kategorie wurden als Rohstoffe vorbelegt.']);
    checks.addRow(['Falls Abzüge mehrjährig sind, müssen die Jahresbeträge gesondert erfasst und geprüft werden.']);
    report.warnings.forEach((warning) => checks.addRow([warning]));
    [income, expenses].forEach((sheet) => {
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
    });
    const buffer = await workbook.xlsx.writeBuffer();
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.attachment(`EUR-Vorbereitung-${report.year}.xlsx`);
    res.send(Buffer.from(buffer));
  } catch (error) {
    failure(res, error);
  }
};

exports.pdf = async (req, res) => {
  try {
    const report = await loadReport(req);
    const doc = new PDFDocument({ margin: 40, size: 'A4', bufferPages: true });
    const chunks = [];
    const completed = new Promise((resolve, reject) => {
      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });
    const money = (value) => value == null ? 'Prüfen' : `${Number(value).toFixed(2).replace('.', ',')} EUR`;
    doc.fontSize(17).text(`EÜR-Vorbereitung ${report.year}`);
    doc.moveDown(0.5).fontSize(9).text('Keine Steuererklärung. Zahlungsdaten, Kategorien, Sonderfälle und Vollständigkeit steuerlich prüfen.');
    doc.text('Alte Ausgaben ohne Kategorie sind als Rohstoffe vorbelegt. Abschreibungen müssen jahresbezogen erfasst werden.');
    doc.moveDown().fontSize(12).text(`Einnahmen: ${money(report.totals.income)}`);
    doc.text(`Abziehbare Ausgaben: ${money(report.totals.expenses)}`);
    doc.text(`Gewinn / Verlust: ${report.totals.result === null ? 'nicht abschließend – Prüfpunkte offen' : money(report.totals.result)}`);
    doc.moveDown().fontSize(12).text('Ausgaben nach Kategorie');
    doc.fontSize(9);
    report.categoryTotals.forEach((item) => doc.text(`${item.label}: ${money(item.amount)}${item.line ? ` (ELSTER 2026: Zeile ${item.line}, prüfen)` : ''}${item.pending ? ` – ${item.pending} offen` : ''}`));
    doc.moveDown().fontSize(12).text('Einnahmen – Einzelaufstellung');
    doc.fontSize(9);
    report.income.forEach((row) => doc.text(`${row.date} | ${row.reference || row.id} | ${row.source} | ${row.description} | ${money(row.amount)} | ${row.status}`));
    doc.moveDown().fontSize(12).text('Ausgaben – Einzelaufstellung');
    doc.fontSize(9);
    report.expenses.forEach((row) => doc.text(`${row.date} | ${row.reference || row.id} | ${row.description} | ${row.category} | Beleg ${money(row.amount)} | Abzug ${money(row.deductible)} | ${row.status}`));
    doc.moveDown().fontSize(12).text('Prüfpunkte');
    doc.fontSize(9);
    if (!report.warnings.length) doc.text('Keine automatischen Prüfpunkte. Steuerliche Prüfung weiterhin erforderlich.');
    report.warnings.forEach((warning) => doc.text(`- ${warning}`));
    doc.end();
    const buffer = await completed;
    res.set('Content-Type', 'application/pdf');
    res.attachment(`EUR-Vorbereitung-${report.year}.pdf`);
    res.send(buffer);
  } catch (error) {
    failure(res, error);
  }
};
