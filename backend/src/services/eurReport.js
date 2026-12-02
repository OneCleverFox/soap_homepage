const categories = require('./eurCategories');

const categoryMap = new Map(categories.map((category) => [category.id, category]));
const cents = (value) => Math.round(Number(value) * 100);
const euros = (value) => value / 100;
const dateText = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
};
const nameOf = (invoice) => {
  const customer = invoice.customer?.customerData || {};
  return customer.company || [customer.firstName, customer.lastName].filter(Boolean).join(' ') || 'Nicht angegeben';
};

function buildEurReport(year, entries, invoices) {
  const warnings = [];
  const income = [];
  const expenses = [];
  const invoiceById = new Map(invoices.map((invoice) => [String(invoice._id), invoice]));
  const invoiceByNumber = new Map(invoices.filter((invoice) => invoice.invoiceNumber).map((invoice) => [String(invoice.invoiceNumber).trim().toLowerCase(), invoice]));

  for (const invoice of invoices) {
    const paid = invoice.status === 'paid' || ['paid', 'refunded'].includes(invoice.payment?.status) ||
      Boolean(invoice.payment?.paidDate) || Number(invoice.payment?.paidAmount) > 0;
    if (!paid) continue;
    const date = dateText(invoice.payment?.paidDate || invoice.dates?.invoiceDate);
    if (!date) {
      warnings.push(`Rechnung ${invoice.invoiceNumber || invoice._id}: Zahlungs-/Belegdatum fehlt; nicht zugeordnet.`);
      continue;
    }
    const invoiceDate = dateText(invoice.dates?.invoiceDate);
    const total = invoice.amounts?.total == null ? NaN : Number(invoice.amounts.total);
    const paidAmount = invoice.payment?.paidAmount == null ? 0 : Number(invoice.payment.paidAmount);
    const partial = Number.isFinite(paidAmount) && Number.isFinite(total) && paidAmount > 0 && cents(paidAmount) < cents(total);
    if (partial && (Number(date.slice(0, 4)) === year || (invoiceDate && Number(invoiceDate.slice(0, 4)) === year))) {
      warnings.push(`Rechnung ${invoice.invoiceNumber || invoice._id}: Teilzahlung; Zahlungsverlauf und Zuordnung zum Steuerjahr prüfen.`);
    }
    if (Number(date.slice(0, 4)) !== year) continue;
    const invalid = !Number.isFinite(total) || total < 0 || !Number.isFinite(paidAmount) || paidAmount < 0 || cents(paidAmount) > cents(total);
    const conflict = invoice.status === 'cancelled' || ['refunded', 'failed'].includes(invoice.payment?.status);
    const amount = paidAmount > 0 ? paidAmount : total;
    const row = {
      id: String(invoice._id), date, reference: invoice.invoiceNumber || '', description: nameOf(invoice),
      source: invoice.source === 'market' ? 'Marktbeleg' : 'Kundenrechnung',
      amount: invalid ? null : euros(cents(amount)), included: !invalid && !conflict,
      status: invalid ? 'Betrag prüfen' : conflict ? 'Storno/Zahlung prüfen' : 'Bezahlt'
    };
    if (!row.included) warnings.push(`Rechnung ${row.reference || row.id}: ${row.status}; nicht eingerechnet.`);
    income.push(row);
  }

  for (const entry of entries) {
    const date = dateText(entry.datum);
    if (!date) {
      warnings.push(`EÜR-Eintrag ${entry.steuerlaufnummer || entry.referenznummer || entry._id}: Zahlungs-/Belegdatum fehlt; nicht zugeordnet.`);
      continue;
    }
    if (Number(date.slice(0, 4)) !== year) continue;
    const amount = entry.betrag == null ? NaN : Number(entry.betrag);
    const validAmount = Number.isFinite(amount) && amount >= 0;
    const base = {
      id: String(entry._id), date, reference: entry.steuerlaufnummer || entry.referenznummer || '',
      description: entry.beschreibung || '', amount: validAmount ? euros(cents(amount)) : null
    };
    if (entry.typ === 'einnahme') {
      const linkedId = entry.invoiceId && String(entry.invoiceId._id || entry.invoiceId);
      const linked = (linkedId && invoiceById.get(linkedId)) || (entry.referenznummer && invoiceByNumber.get(String(entry.referenznummer).trim().toLowerCase()));
      const includedInvoice = linked && income.find((item) => item.id === String(linked._id) && item.included);
      const maybeDuplicate = !linked && validAmount && income.some((item) => item.included && item.date === date && cents(item.amount) === cents(amount));
      let status = 'Bezahlt';
      let included = true;
      if (linked || linkedId) {
        included = false;
        status = includedInvoice ? 'Bereits als Rechnung erfasst' : 'Verknüpfte Rechnung prüfen';
        if (!includedInvoice) warnings.push(`Einnahme ${base.reference || base.id}: ${status}; nicht eingerechnet.`);
      } else if (!validAmount || !['bezahlt', 'offen'].includes(entry.einnahmeZahlstatus)) {
        included = false;
        status = 'Betrag oder Bezahlstatus prüfen';
        warnings.push(`Einnahme ${base.reference || base.id}: ${status}; nicht eingerechnet.`);
      } else if (entry.einnahmeZahlstatus === 'offen') {
        included = false;
        status = 'Offen';
      } else if (maybeDuplicate && !entry.einnahmeEigenstaendig) {
        included = false;
        status = 'Mögliche Dublette prüfen';
        warnings.push(`Einnahme ${base.reference || base.id}: gleicher Betrag und Tag wie eine Rechnung; nicht eingerechnet.`);
      }
      income.push({ ...base, source: 'Manuelle Einnahme', included, status });
      continue;
    }
    const category = categoryMap.get(entry.steuerKategorie || 'rohstoffe');
    let deductible = validAmount ? euros(cents(amount)) : null;
    let status = 'Berücksichtigt';
    if (!category || !validAmount) {
      deductible = null;
      status = 'Kategorie oder Betrag prüfen';
    } else if (category.review || (category.manualDeduction && entry.steuerAbzug != null)) {
      const value = entry.steuerAbzug;
      if (value == null || !Number.isFinite(Number(value)) || Number(value) < 0 || cents(value) > cents(amount)) {
        deductible = null;
        status = 'Abziehbaren Betrag prüfen';
      } else {
        deductible = euros(cents(value));
        status = 'Manuell bestätigt';
      }
    }
    if (deductible === null) warnings.push(`Ausgabe ${base.reference || base.id}: ${status}; nicht eingerechnet.`);
    expenses.push({
      ...base, source: entry.fahrt ? 'Fahrtkosten' : entry.strom ? 'Stromkosten' : 'EÜR-Beleg', category: category?.label || 'Unbekannte Kategorie',
      categoryId: category?.id || '', line: year === 2026 ? (category?.line2026 || '') : '',
      deductible, included: deductible !== null, status
    });
  }

  const totalIncome = euros(income.filter((row) => row.included).reduce((sum, row) => sum + cents(row.amount), 0));
  const totalExpenses = euros(expenses.filter((row) => row.included).reduce((sum, row) => sum + cents(row.deductible), 0));
  const categoryTotals = categories.map((category) => {
    const rows = expenses.filter((row) => row.categoryId === category.id);
    return {
      id: category.id, label: category.label, line: year === 2026 ? (category.line2026 || '') : '',
      amount: euros(rows.filter((row) => row.included).reduce((sum, row) => sum + cents(row.deductible), 0)),
      pending: rows.filter((row) => !row.included).length
    };
  }).filter((category) => category.amount || category.pending || expenses.some((row) => row.categoryId === category.id));
  income.sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
  expenses.sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
  return {
    year, income, expenses, warnings, categoryTotals,
    totals: { income: totalIncome, expenses: totalExpenses, result: warnings.length ? null : euros(cents(totalIncome) - cents(totalExpenses)) }
  };
}

module.exports = { buildEurReport };
