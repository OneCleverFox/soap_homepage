const mongoose = require('mongoose');
const Invoice = require('../models/Invoice');
const years = require('../services/geschaeftsjahr');

const isPaid = (invoice) => invoice.status === 'paid' || ['paid', 'refunded'].includes(invoice.payment?.status) ||
  Boolean(invoice.payment?.paidDate) || Number(invoice.payment?.paidAmount) > 0;

// Jahre, deren EÜR durch den Vorgang berührt werden: das Jahr einer bereits bezahlten Rechnung
// sowie alle im Request angegebenen Rechnungs-/Zahlungsdaten. Eine unbezahlte Rechnung eines
// abgeschlossenen Jahres darf also im Folgejahr noch bezahlt werden.
function requestYears(body = {}) {
  const dates = [body.dates?.invoiceDate, body.payment?.paidDate, body.paidDate, body.invoiceDate, body.date];
  const result = dates.map(years.yearOf);
  if (body.status === 'paid' && !body.paidDate && !body.payment?.paidDate) result.push(new Date().getUTCFullYear());
  return result;
}

async function guardClosedYear(req, res, next) {
  try {
    const affected = requestYears(req.body);
    if (req.params?.id && mongoose.isValidObjectId(req.params.id)) {
      const invoice = await Invoice.findById(req.params.id).select('status payment dates.invoiceDate').lean();
      if (invoice && isPaid(invoice)) affected.push(years.yearOf(invoice.payment?.paidDate || invoice.dates?.invoiceDate));
    }
    if (req.method === 'POST' && !req.params?.id && !affected.some(Number.isInteger)) affected.push(new Date().getUTCFullYear());
    await years.assertYearsOpen(affected);
    next();
  } catch (error) {
    if (years.respondIfYearClosed(res, error)) return;
    console.error('Prüfung des Geschäftsjahres fehlgeschlagen:', error);
    res.status(500).json({ success: false, message: 'Der Status des Geschäftsjahres konnte nicht geprüft werden.' });
  }
}

module.exports = { guardClosedYear, requestYears };
