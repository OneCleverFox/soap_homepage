const GuVRechnung = require('../models/GuVRechnung');
const Invoice = require('../models/Invoice');
const { buildEurReport } = require('./eurReport');
const { isYearClosed, uniqueYears } = require('./geschaeftsjahr');

const REPORT_ENTRY_FIELDS = 'datum typ betrag beschreibung referenznummer steuerlaufnummer steuerlaufnummerWert steuerlaufnummerTyp steuerlaufnummerJahr steuerKategorie steuerAbzug einnahmeZahlstatus einnahmeEigenstaendig invoiceId fahrt strom createdAt';
const REPORT_INVOICE_FIELDS = 'invoiceNumber dates.invoiceDate status payment amounts.total customer.customerData.company customer.customerData.firstName customer.customerData.lastName source createdAt';

async function loadYearData(year) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const [entries, invoices] = await Promise.all([
    GuVRechnung.find({ $or: [{ datum: { $gte: start, $lt: end } }, { geschaeftsjahr: year }, { datum: null, geschaeftsjahr: null }] })
      .select(REPORT_ENTRY_FIELDS).lean(),
    Invoice.find({}).select(REPORT_INVOICE_FIELDS).lean()
  ]);
  return { entries, invoices };
}

// Vergleicht die gespeicherten Nummern mit der aus dem Jahresbericht berechneten Reihenfolge.
function planRenumbering(year, entries, report) {
  const rows = new Map([...report.income, ...report.expenses].map((row) => [row.id, row]));
  const operations = [];
  for (const entry of entries) {
    const id = String(entry._id);
    const row = rows.get(id);
    const stored = { label: entry.steuerlaufnummer || null, wert: entry.steuerlaufnummerWert ?? null, typ: entry.steuerlaufnummerTyp || null, jahr: entry.steuerlaufnummerJahr ?? null };
    // Zeilen ohne Eintrag im Bericht gehören nicht in dieses Jahr; nur deren Altnummern dieses Jahres werden entfernt.
    const target = row
      ? { label: row.belegnummer, wert: row.belegnummerWert, typ: row.belegnummerTyp, jahr: year }
      : stored.jahr === year ? { label: null, wert: null, typ: null, jahr: null } : null;
    if (!target) continue;
    if (stored.label === target.label && stored.wert === target.wert && stored.typ === target.typ && stored.jahr === target.jahr) continue;
    operations.push({
      updateOne: {
        filter: { _id: entry._id },
        update: { $set: { steuerlaufnummer: target.label, steuerlaufnummerWert: target.wert, steuerlaufnummerTyp: target.typ, steuerlaufnummerJahr: target.jahr } }
      }
    });
  }
  return operations;
}

async function applyRenumbering(year, entries, report, { knownOpen = false } = {}) {
  if (!knownOpen && await isYearClosed(year)) return { year, skipped: true, closed: true, updated: 0 };
  const operations = planRenumbering(year, entries, report);
  if (operations.length) await GuVRechnung.bulkWrite(operations, { ordered: true });
  return { year, skipped: false, updated: operations.length, einnahmen: report.income.length, ausgaben: report.expenses.length };
}

// Vergibt die Belegnummern eines offenen Geschäftsjahres neu und lückenlos. Abgeschlossene Jahre bleiben unverändert.
async function renumberYear(year) {
  if (!Number.isInteger(year)) return { year, skipped: true, updated: 0 };
  if (await isYearClosed(year)) return { year, skipped: true, closed: true, updated: 0 };
  const { entries, invoices } = await loadYearData(year);
  return applyRenumbering(year, entries, buildEurReport(year, entries, invoices));
}

async function renumberYears(years) {
  const results = [];
  for (const year of uniqueYears(years)) results.push(await renumberYear(year));
  return results;
}

// Darf einen Speichervorgang nie fehlschlagen lassen: Fehler werden protokolliert, der nächste Abgleich holt sie nach.
async function renumberYearsSafely(years) {
  try {
    return await renumberYears(years);
  } catch (error) {
    console.error('Belegnummern konnten nicht aktualisiert werden:', error);
    return [];
  }
}

async function allKnownYears() {
  const [entryYears, invoiceYears] = await Promise.all([
    GuVRechnung.aggregate([
      { $match: { datum: { $type: 'date' } } },
      { $group: { _id: { $year: '$datum' } } }
    ]),
    Invoice.aggregate([
      { $project: { invoiceYear: { $cond: [{ $eq: [{ $type: '$dates.invoiceDate' }, 'date'] }, { $year: '$dates.invoiceDate' }, null] }, paidYear: { $cond: [{ $eq: [{ $type: '$payment.paidDate' }, 'date'] }, { $year: '$payment.paidDate' }, null] } } },
      { $group: { _id: { invoiceYear: '$invoiceYear', paidYear: '$paidYear' } } }
    ])
  ]);
  return uniqueYears([
    ...entryYears.map((row) => row._id),
    ...invoiceYears.flatMap((row) => [row._id.invoiceYear, row._id.paidYear])
  ]).filter((year) => year >= 2000 && year <= 2100);
}

async function verifyAllOpenYears() {
  return renumberYearsSafely(await allKnownYears());
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Prüft beim Start und danach täglich, ob die Belegnummern aller offenen Jahre lückenlos sind.
function startBelegnummernCheck() {
  const run = () => verifyAllOpenYears()
    .then((results) => {
      const changed = results.filter((result) => result.updated > 0);
      if (changed.length) console.log('Belegnummern korrigiert:', changed.map((item) => `${item.year}: ${item.updated}`).join(', '));
    })
    .catch((error) => console.error('Belegnummern-Prüfung fehlgeschlagen:', error));
  setTimeout(run, 15000).unref();
  setInterval(run, DAY_MS).unref();
}

module.exports = { loadYearData, planRenumbering, applyRenumbering, renumberYear, renumberYears, renumberYearsSafely, verifyAllOpenYears, startBelegnummernCheck };
