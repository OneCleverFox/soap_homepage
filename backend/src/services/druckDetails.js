const toNumber = (value, max) => {
  const number = parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(number) && number >= 0 ? Math.min(number, max) : 0;
};

const toText = (value, maxLength) => String(value ?? '').trim().slice(0, maxLength);

// Bereinigt die Angaben eines 3D-Druck-Produkts aus dem Admin-Formular.
function normalizeDruckDetails(details = {}) {
  const source = details && typeof details === 'object' ? details : {};
  return {
    material: toText(source.material, 100),
    farbe: toText(source.farbe, 100),
    schichthoehe: toNumber(source.schichthoehe, 10),
    nachbearbeitung: toText(source.nachbearbeitung, 200),
    temperaturbestaendigkeit: toNumber(source.temperaturbestaendigkeit, 1000),
    nichtFuerKinder: source.nichtFuerKinder !== false && source.nichtFuerKinder !== 'false'
  };
}

module.exports = { normalizeDruckDetails };
