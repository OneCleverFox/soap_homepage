const { calculateEffectivePrice } = require('../utils/pricing');

// SumUp bietet keine Artikel-Schnittstelle; Artikel kommen nur per CSV-Import (Katalog → Artikel → „Artikel importieren“).
// Damit nicht jedes Mal alle Produkte importiert werden müssen, merkt sich das Backend den zuletzt exportierten Stand
// jeder Zeile und kann gezielt nur neue bzw. geänderte Produkte exportieren.

const CATEGORY_LABELS = { seife: 'Seife', werkstuck: 'Werkstueck', schmuck: 'Schmuck', druck3d: '3D-Druck', deko: 'Deko-Unikat' };
const BASE_HEADERS = ['Name', 'Price', 'Tax', 'SKU', 'Barcode', 'Category', 'Description'];

const sanitize = (value) => (value === null || value === undefined ? '' : String(value).replace(/\r?\n|\r/g, ' ').trim());
const csvEscape = (value) => `"${sanitize(value).replace(/"/g, '""')}"`;
const formatPrice = (value) => {
  const number = Number(value || 0);
  return Number.isFinite(number) && number >= 0 ? number.toFixed(2) : '0.00';
};

function buildDescription(product) {
  const short = sanitize(product.beschreibung?.kurz);
  const details = [];
  if (product.gramm) details.push(`${product.gramm}g`);
  if (product.seife) details.push(product.seife);
  if (product.aroma) details.push(product.aroma);
  const base = short || sanitize(product.beschreibung?.lang);
  return [base, details.join(' | ')].filter(Boolean).join(' | ');
}

// Eine Zeile je Produkt. Der Preis ist der aktuelle Kundenpreis (bei laufendem Sale der reduzierte Preis).
function buildSumupRows(products, { imageBaseUrl = '', includeImages = false } = {}) {
  return products.map((product) => {
    const id = String(product._id);
    const pricing = calculateEffectivePrice(product);
    const cells = [
      product.name,
      formatPrice(pricing.effectivePrice),
      '0',
      sanitize(product.article_number) || id,
      '',
      CATEGORY_LABELS[product.kategorie] || 'Allgemein',
      buildDescription(product)
    ].map(sanitize);
    let image = '';
    if (includeImages) {
      if (product.bilder?.hauptbildData?.contentType) image = `${imageBaseUrl}/api/portfolio/${id}/hauptbild.jpg`;
      else if (product.bilder?.galerie?.[0]?.contentType) image = `${imageBaseUrl}/api/portfolio/${id}/galerie/0.jpg`;
    }
    return { id, name: sanitize(product.name), cells, image, signature: JSON.stringify(cells) };
  });
}

// Vergleicht die aktuellen Zeilen mit dem Stand des letzten Exports (Produkt-ID → Signatur).
function diffAgainstSnapshot(rows, snapshot = {}) {
  const neu = rows.filter((row) => !(row.id in snapshot));
  const geaendert = rows.filter((row) => row.id in snapshot && snapshot[row.id] !== row.signature);
  const currentIds = new Set(rows.map((row) => row.id));
  const entfernt = Object.keys(snapshot).filter((id) => !currentIds.has(id));
  return { neu, geaendert, entfernt };
}

function toSumupCsv(rows, { includeImages = false } = {}) {
  const headers = includeImages ? [...BASE_HEADERS, 'Image'] : BASE_HEADERS;
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push([...row.cells, ...(includeImages ? [row.image] : [])].map(csvEscape).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

const snapshotOf = (rows) => Object.fromEntries(rows.map((row) => [row.id, row.signature]));

module.exports = { buildSumupRows, diffAgainstSnapshot, toSumupCsv, snapshotOf };
