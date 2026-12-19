// Kategorien, die weiterhin im Admin-Bereich gepflegt werden, Kunden aber nicht mehr angezeigt werden.
// Seifen werden nicht mehr verkauft; Produkte ohne Kategorie stammen aus der Seifen-Zeit.
const HIDDEN_SHOP_CATEGORIES = ['seife'];

const shopVisibleFilter = () => ({ kategorie: { $nin: [...HIDDEN_SHOP_CATEGORIES, null] } });

const isShopVisible = (product) =>
  Boolean(product && product.kategorie && !HIDDEN_SHOP_CATEGORIES.includes(product.kategorie));

module.exports = { HIDDEN_SHOP_CATEGORIES, shopVisibleFilter, isShopVisible };
