const KILOMETERSATZ = 0.30;

function prepareFahrtkosten(body) {
  const { datum, start, ziel, anlass, kilometer, bestaetigt } = body;
  const date = typeof datum === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(datum) ? new Date(`${datum}T00:00:00.000Z`) : null;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== datum || date.getUTCFullYear() < 2000 || date.getUTCFullYear() > 2100) {
    throw new Error('Bitte ein gültiges Fahrtdatum zwischen 2000 und 2100 angeben.');
  }
  const text = [start, ziel, anlass].map((value) => typeof value === 'string' ? value.trim() : '');
  if (text.some((value) => !value || value.length > 120)) {
    throw new Error('Bitte Start, Ziel und geschäftlichen Anlass mit jeweils höchstens 120 Zeichen angeben.');
  }
  const distance = String(kilometer ?? '').replace(',', '.');
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(distance) || Number(distance) <= 0 || typeof bestaetigt !== 'boolean') {
    throw new Error('Bitte eine positive Kilometerzahl mit höchstens zwei Nachkommastellen und einen gültigen Prüfstatus angeben.');
  }
  const km = Number(distance);
  const [whole, fraction = ''] = distance.split('.');
  const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  const betrag = Math.round(hundredths * 30 / 100) / 100;
  if (betrag <= 0) throw new Error('Der berechnete Fahrtkostenbetrag muss mindestens 0,01 EUR betragen.');
  const [von, nach, zweck] = text;
  return {
    datum: date,
    geschaeftsjahr: date.getUTCFullYear(),
    typ: 'sonstiges',
    steuerKategorie: 'fahrtkosten',
    betrag,
    steuerAbzug: bestaetigt ? betrag : null,
    beschreibung: `Fahrt: ${von} - ${nach}; Anlass: ${zweck} (${km.toLocaleString('de-DE')} km x 0,30 EUR/km)`,
    fahrt: { start: von, ziel: nach, anlass: zweck, kilometer: km, kilometersatz: KILOMETERSATZ }
  };
}

module.exports = { prepareFahrtkosten };
