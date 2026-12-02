const categories = require('./eurCategories');

const categoryIds = categories.map((category) => category.id);

function categoryFilter(category) {
  if (category === 'einnahme') return { typ: 'einnahme' };
  if (category === 'rohstoffe') {
    return { typ: { $ne: 'einnahme' }, steuerKategorie: { $in: ['rohstoffe', null, ''] } };
  }
  if (category === 'unbekannt') {
    return { typ: { $ne: 'einnahme' }, steuerKategorie: { $nin: [...categoryIds, null, ''] } };
  }
  if (categoryIds.includes(category)) return { typ: { $ne: 'einnahme' }, steuerKategorie: category };
  return null;
}

function buildFilterOptions(entryGroups, invoiceGroups) {
  const years = new Map();
  const addYear = (year) => {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
    if (!years.has(year)) years.set(year, new Set());
    return years.get(year);
  };
  for (const { _id: group } of entryGroups) {
    const values = addYear(group.year);
    if (!values) continue;
    const category = group.typ === 'einnahme' ? 'einnahme'
      : !group.category ? 'rohstoffe'
      : categoryIds.includes(group.category) ? group.category : 'unbekannt';
    values.add(category);
  }
  for (const { _id: group } of invoiceGroups) {
    addYear(group.invoiceYear);
    addYear(group.paidYear);
  }
  return [...years.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, values]) => ({ year, kategorien: [...values] }));
}

module.exports = { categoryFilter, buildFilterOptions };
