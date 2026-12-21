const { calculateEffectivePrice } = require('../utils/pricing');

const CATEGORY_LABELS = {
  seife: 'Seife',
  werkstuck: 'Werkstück',
  schmuck: 'Schmuck',
  druck3d: '3D-Druck',
  deko: 'Deko-Unikat',
  bilder: 'Bild',
  plotter: 'Plotterarbeit'
};

// Spaltenreihenfolge des Meta-Katalog-Feeds (Commerce Manager / WhatsApp Business)
const FEED_COLUMNS = [
  'id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link',
  'additional_image_link', 'brand', 'sale_price', 'sale_price_effective_date', 'product_type', 'quantity_to_sell_on_facebook',
  'custom_label_0', 'custom_label_1'
];

const plainText = (value) => String(value || '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const money = (value) => `${Number(value).toFixed(2)} EUR`;
const trimSlash = (value) => String(value || '').replace(/\/+$/, '');

const metaDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? `${date.toISOString().slice(0, 16)}+00:00` : '';
};

// Der Zeitraum muss bei jedem Feed-Abruf gleich bleiben – sonst wertet Meta die Artikel jedes Mal als geändert und prüft sie
// für WhatsApp erneut. Ohne Daten gilt der Sale, bis er entfernt wird; fehlt nur ein Datum, wird ein fester Wert eingesetzt.
const saleZeitraum = (startsAt, endsAt) => (!startsAt && !endsAt
  ? ''
  : `${metaDate(startsAt || '2000-01-01T00:00:00Z')}/${metaDate(endsAt || '2099-12-31T23:59:00Z')}`);

function describe(product) {
  const text = plainText(product.beschreibung?.kurz) || plainText(product.beschreibung?.lang);
  const category = CATEGORY_LABELS[product.kategorie] || 'Produkt';
  // Meta empfiehlt aussagekräftige Beschreibungen; ohne Text wird eine kurze Standardbeschreibung erzeugt.
  return (text || `${product.name} – handgemachtes Produkt (${category}) der Manufaktur.`).slice(0, 9999);
}

const hasMainImage = (product) => Boolean(product.bilder?.hauptbildData?.contentType || product.bilder?.hauptbild);

// Galeriebilder, die bei mehreren Produkten identisch sind (z. B. der Hinweis „Gesetzliche Gewährleistung“),
// zeigen nicht das Produkt selbst. Meta lehnt Artikel mit solchen Text-/QR-Code-Grafiken bei der Prüfung
// (u. a. für WhatsApp) ab, deshalb bleiben sie im Shop sichtbar, gehen aber nicht in den Feed.
const SHARED_IMAGE_MIN_PRODUCTS = 3;
const EMPTY_IMAGE_FINGERPRINT = /^0:/;

function sharedGalleryFingerprints(products) {
  const owners = new Map();
  for (const product of products) {
    for (const fingerprint of new Set(product.galerieFingerprints || [])) {
      owners.set(fingerprint, (owners.get(fingerprint) || 0) + 1);
    }
  }
  return new Set([...owners].filter(([, count]) => count >= SHARED_IMAGE_MIN_PRODUCTS).map(([fingerprint]) => fingerprint));
}

function productGalleryIndexes(product, sharedFingerprints) {
  const galleryCount = Array.isArray(product.bilder?.galerie) ? product.bilder.galerie.length : 0;
  const fingerprints = product.galerieFingerprints;
  return Array.from({ length: galleryCount }, (_, index) => index)
    .filter((index) => {
      const fingerprint = fingerprints?.[index];
      return !fingerprint || (!sharedFingerprints.has(fingerprint) && !EMPTY_IMAGE_FINGERPRINT.test(fingerprint));
    })
    .slice(0, 10);
}

// Wandelt aktive Shop-Produkte in Feed-Zeilen um. Produkte ohne Preis oder Hauptbild lehnt Meta ab und werden übersprungen.
function buildMetaFeedRows(products, stockById, { shopUrl, apiUrl, brand }) {
  const rows = [];
  const skipped = [];
  const sharedFingerprints = sharedGalleryFingerprints(products);
  for (const product of products) {
    const id = String(product._id);
    const pricing = calculateEffectivePrice(product);
    if (product.aktiv !== true) continue;
    // Plotterarbeiten „auf Anfrage“ gehen mit Preis 0.00 EUR in den Feed (Meta verlangt einen Preiswert)
    if (!(pricing.basePrice > 0) && product.kategorie !== 'plotter') { skipped.push({ id, name: product.name, reason: 'Kein Preis' }); continue; }
    if (!hasMainImage(product)) { skipped.push({ id, name: product.name, reason: 'Kein Hauptbild' }); continue; }
    const stock = Math.max(0, Math.floor(Number(stockById.get(id)) || 0));
    const galleryIndexes = productGalleryIndexes(product, sharedFingerprints);
    const saleActive = pricing.isOnSale && pricing.effectivePrice < pricing.basePrice && pricing.effectivePrice > 0;
    rows.push({
      id,
      title: plainText(product.name).slice(0, 200),
      description: describe(product),
      availability: stock > 0 ? 'in stock' : 'out of stock',
      condition: 'new',
      price: money(pricing.basePrice),
      link: `${trimSlash(shopUrl)}/products/${id}`,
      image_link: `${trimSlash(apiUrl)}/api/portfolio/${id}/hauptbild.jpg`,
      additional_image_link: galleryIndexes.map((index) => `${trimSlash(apiUrl)}/api/portfolio/${id}/galerie/${index}.jpg`).join(','),
      brand,
      sale_price: saleActive ? money(pricing.effectivePrice) : '',
      sale_price_effective_date: saleActive ? saleZeitraum(pricing.startsAt, pricing.endsAt) : '',
      product_type: CATEGORY_LABELS[product.kategorie] || 'Sonstiges',
      quantity_to_sell_on_facebook: String(stock),
      // Für automatisch gefilterte Sets/Kollektionen im Commerce Manager (Kategorie bzw. laufender Sale)
      custom_label_0: CATEGORY_LABELS[product.kategorie] || 'Sonstiges',
      custom_label_1: saleActive ? 'Sale' : ''
    });
  }
  return { rows, skipped };
}

const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

function toCsv(rows) {
  return [
    FEED_COLUMNS.join(','),
    ...rows.map((row) => FEED_COLUMNS.map((column) => csvCell(row[column])).join(','))
  ].join('\n') + '\n';
}

module.exports = { FEED_COLUMNS, buildMetaFeedRows, toCsv };
