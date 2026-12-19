const express = require('express');
const crypto = require('crypto');
const Portfolio = require('../models/Portfolio');
const Bestand = require('../models/Bestand');
const { buildMetaFeedRows, toCsv } = require('../services/metaCatalogFeed');
const { shopVisibleFilter } = require('../services/shopSichtbarkeit');

const router = express.Router();

const DEFAULT_SHOP_URL = 'https://gluecksmomente-manufaktur.vercel.app';

function shopUrl() {
  if (process.env.META_FEED_SHOP_URL) return process.env.META_FEED_SHOP_URL;
  const fromEnv = String(process.env.FRONTEND_URL || '').split(',').map((url) => url.trim()).find((url) => url.startsWith('https://'));
  return fromEnv || DEFAULT_SHOP_URL;
}

// Bilder müssen für Meta öffentlich über https erreichbar sein; hinter Railway liefert der Proxy das Protokoll.
function apiUrl(req) {
  if (process.env.META_FEED_API_URL) return process.env.META_FEED_API_URL;
  const protocol = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return `${protocol}://${req.get('host')}`;
}

// Optionaler Schutz: Ist META_FEED_TOKEN gesetzt, muss der Abruf ?token=... enthalten.
function tokenValid(req) {
  const expected = process.env.META_FEED_TOKEN;
  if (!expected) return true;
  const given = Buffer.from(String(req.query.token || ''));
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && crypto.timingSafeEqual(given, wanted);
}

// Kurzer Fingerabdruck je Galeriebild (Länge + Ausschnitt der Base64-Daten), berechnet in der Datenbank,
// damit identische Bilder erkannt werden, ohne alle Bilddaten zu laden.
const GALLERY_FINGERPRINTS = {
  $map: {
    input: { $ifNull: ['$bilder.galerie', []] },
    as: 'bild',
    in: {
      $let: {
        vars: { data: { $ifNull: ['$$bild.data', ''] } },
        in: { $concat: [{ $toString: { $strLenCP: '$$data' } }, ':', { $substrCP: ['$$data', 200, 64] }] }
      }
    }
  }
};

const FEED_PROJECTION = {
  name: 1, kategorie: 1, preis: 1, sale: 1, aktiv: 1, 'beschreibung.kurz': 1, 'beschreibung.lang': 1,
  'bilder.hauptbild': 1, 'bilder.hauptbildData.contentType': 1, 'bilder.galerie.contentType': 1,
  galerieFingerprints: GALLERY_FINGERPRINTS
};

// @route   GET /api/feeds/meta-katalog.csv
// @desc    Produkt-Feed aller aktiven Shop-Produkte für den Meta Commerce Manager (WhatsApp-/Facebook-Katalog)
// @access  Public (nur Daten, die auch im Shop öffentlich sind)
router.get('/meta-katalog.csv', async (req, res) => {
  if (!tokenValid(req)) return res.status(403).json({ success: false, message: 'Ungültiger Feed-Schlüssel.' });
  try {
    const [products, stock] = await Promise.all([
      Portfolio.find({ aktiv: true, ...shopVisibleFilter() })
        .select(FEED_PROJECTION)
        .sort({ reihenfolge: 1, name: 1 })
        .lean(),
      Bestand.find({ typ: 'produkt' }).select('artikelId menge').lean()
    ]);
    const stockById = new Map(stock.filter((entry) => entry.artikelId).map((entry) => [String(entry.artikelId), entry.menge]));
    const { rows, skipped } = buildMetaFeedRows(products, stockById, {
      shopUrl: shopUrl(),
      apiUrl: apiUrl(req),
      brand: process.env.META_FEED_BRAND || 'Glücksmomente Manufaktur'
    });
    if (skipped.length) console.warn(`Meta-Feed: ${skipped.length} Produkt(e) übersprungen:`, skipped.map((item) => `${item.name} (${item.reason})`).join(', '));
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.set('X-Feed-Products', String(rows.length));
    res.set('X-Feed-Skipped', String(skipped.length));
    res.send(toCsv(rows));
  } catch (error) {
    console.error('Meta-Feed konnte nicht erstellt werden:', error);
    res.status(500).json({ success: false, message: 'Produkt-Feed konnte nicht erstellt werden.' });
  }
});

module.exports = router;
