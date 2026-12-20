const toText = (value, maxLength) => String(value ?? '').trim().slice(0, maxLength);
const toBool = (value) => value === true || value === 'true';

// Bereinigt die Angaben eines Bildes aus dem Admin-Formular. Rahmen/Glas nur bei gerahmten Bildern, Auflage nur bei Drucken.
function normalizeBildDetails(details = {}) {
  const source = details && typeof details === 'object' ? details : {};
  const bildart = source.bildart === 'druck' ? 'druck' : 'original';
  const gerahmt = toBool(source.gerahmt);
  const jahr = Number.parseInt(source.entstehungsjahr, 10);
  return {
    bildart,
    technik: toText(source.technik, 100),
    untergrund: toText(source.untergrund, 100),
    motiv: toText(source.motiv, 150),
    auflage: bildart === 'druck' ? toText(source.auflage, 60) : '',
    entstehungsjahr: jahr >= 1900 && jahr <= 2100 ? jahr : null,
    signiert: toBool(source.signiert),
    gerahmt,
    rahmen: gerahmt ? toText(source.rahmen, 150) : '',
    mitGlas: gerahmt && toBool(source.mitGlas),
    aufhaengung: toText(source.aufhaengung, 100),
    rechteBestaetigt: toBool(source.rechteBestaetigt)
  };
}

module.exports = { normalizeBildDetails };
