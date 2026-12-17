const { calculateEffectivePrice } = require('../utils/pricing');

const CATEGORY_LABELS = {
  seife: 'Seife',
  werkstuck: 'Werkstück',
  schmuck: 'Schmuck',
  druck3d: '3D-Druck'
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

function describe(product) {
  const text = plainText(product.beschreibung?.kurz) || plainText(product.beschreibung?.lang);
  const category = CATEGORY_LABELS[product.kategorie] || 'Produkt';
  // Meta empfiehlt aussagekräftige Beschreibungen; ohne Text wird eine kurze Standardbeschreibung erzeugt.
  return (text || `${product.name} – handgemachtes Produkt (${category}) der Manufaktur.`).slice(0, 9999);
}

const hasMainImage = (product) => Boolean(product.bilder?.hauptbildData?.contentType || product.bilder?.hauptbild);

// Wandelt aktive Shop-Produkte in Feed-Zeilen um. Produkte ohne Preis oder Hauptbild lehnt Meta ab und werden übersprungen.
function buildMetaFeedRows(products, stockById, { shopUrl, apiUrl, brand, now = new Date() }) {
  const rows = [];
  const skipped = [];
  for (const product of products) {
    const id = String(product._id);
    const pricing = calculateEffectivePrice(product);
    if (product.aktiv !== true) continue;
    if (!(pricing.basePrice > 0)) { skipped.push({ id, name: product.name, reason: 'Kein Preis' }); continue; }
    if (!hasMainImage(product)) { skipped.push({ id, name: product.name, reason: 'Kein Hauptbild' }); continue; }
    const stock = Math.max(0, Math.floor(Number(stockById.get(id)) || 0));
    const galleryCount = Array.isArray(product.bilder?.galerie) ? product.bilder.galerie.length : 0;
    const saleActive = pricing.isOnSale && pricing.effectivePrice < pricing.basePrice && pricing.effectivePrice > 0;
    const saleStart = metaDate(pricing.startsAt || now);
    const saleEnd = metaDate(pricing.endsAt || new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000));
    rows.push({
      id,
      title: plainText(product.name).slice(0, 200),
      description: describe(product),
      availability: stock > 0 ? 'in stock' : 'out of stock',
      condition: 'new',
      price: money(pricing.basePrice),
      link: `${trimSlash(shopUrl)}/products/${id}`,
      image_link: `${trimSlash(apiUrl)}/api/portfolio/${id}/hauptbild.jpg`,
      additional_image_link: Array.from({ length: Math.min(galleryCount, 10) }, (_, index) => `${trimSlash(apiUrl)}/api/portfolio/${id}/galerie/${index}.jpg`).join(','),
      brand,
      sale_price: saleActive ? money(pricing.effectivePrice) : '',
      sale_price_effective_date: saleActive ? `${saleStart}/${saleEnd}` : '',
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
