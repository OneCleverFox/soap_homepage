const GeschaeftsjahrStatus = require('../models/GeschaeftsjahrStatus');

class YearClosedError extends Error {
  constructor(years) {
    const list = years.join(', ');
    super(years.length === 1
      ? `Das Geschäftsjahr ${list} ist abgeschlossen. Bitte zuerst auf der EÜR-Seite wieder öffnen.`
      : `Die Geschäftsjahre ${list} sind abgeschlossen. Bitte zuerst auf der EÜR-Seite wieder öffnen.`);
    this.name = 'YearClosedError';
    this.status = 423;
    this.years = years;
  }
}

const yearOf = (value) => {
  if (value == null || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.getUTCFullYear();
};

const uniqueYears = (years) => [...new Set(years.filter((year) => Number.isInteger(year)))].sort();

async function closedYearsAmong(years) {
  const list = uniqueYears(years);
  if (!list.length) return [];
  const rows = await GeschaeftsjahrStatus.find({ jahr: { $in: list }, abgeschlossen: true }).select('jahr').lean();
  return rows.map((row) => row.jahr).sort();
}

async function isYearClosed(year) {
  return (await closedYearsAmong([year])).length > 0;
}

async function assertYearsOpen(years) {
  const closed = await closedYearsAmong(years);
  if (closed.length) throw new YearClosedError(closed);
}

async function getYearStatus(year) {
  const row = await GeschaeftsjahrStatus.findOne({ jahr: year }).lean();
  return {
    year,
    closed: Boolean(row?.abgeschlossen),
    closedAt: row?.abgeschlossen ? row.abgeschlossenAm : null,
    reopenedAt: row?.wiedergeoeffnetAm || null
  };
}

async function setYearClosed(year, closed, user = null) {
  const now = new Date();
  const update = closed
    ? { $set: { abgeschlossen: true, abgeschlossenAm: now } }
    : { $set: { abgeschlossen: false, wiedergeoeffnetAm: now } };
  update.$push = { verlauf: { aktion: closed ? 'abgeschlossen' : 'wiedergeoeffnet', zeitpunkt: now, benutzer: user } };
  await GeschaeftsjahrStatus.findOneAndUpdate({ jahr: year }, update, { upsert: true, new: true, setDefaultsOnInsert: true });
  return getYearStatus(year);
}

// Antwortet bei gesperrten Jahren mit HTTP 423; für alle anderen Fehler wird `false` zurückgegeben.
function respondIfYearClosed(res, error) {
  if (!(error instanceof YearClosedError)) return false;
  res.status(error.status).json({ success: false, code: 'YEAR_CLOSED', message: error.message, years: error.years });
  return true;
}

module.exports = { YearClosedError, yearOf, uniqueYears, closedYearsAmong, isYearClosed, assertYearsOpen, getYearStatus, setYearClosed, respondIfYearClosed };
