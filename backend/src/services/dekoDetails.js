const toText = (value, maxLength) => String(value ?? '').trim().slice(0, maxLength);
const toBool = (value) => value === true || value === 'true';

// Bereinigt die Angaben eines Deko-Unikats aus dem Admin-Formular. Ohne Beleuchtung werden die Batterieangaben geleert.
function normalizeDekoDetails(details = {}) {
  const source = details && typeof details === 'object' ? details : {};
  const mitBeleuchtung = toBool(source.mitBeleuchtung);
  return {
    material: toText(source.material, 100),
    farbe: toText(source.farbe, 100),
    mitBeleuchtung,
    beleuchtung: mitBeleuchtung ? toText(source.beleuchtung, 200) : '',
    batterietyp: mitBeleuchtung ? toText(source.batterietyp, 100) : '',
    batterienEnthalten: mitBeleuchtung && toBool(source.batterienEnthalten)
  };
}

module.exports = { normalizeDekoDetails };
