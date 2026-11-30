const categories = [
  { id: 'rohstoffe', label: 'Waren, Roh- und Hilfsstoffe', line2026: '29', review: false },
  { id: 'fremdleistungen', label: 'Bezogene Fremdleistungen', line2026: '30', review: false },
  { id: 'verpackung_versand', label: 'Verpackung und Versand', review: false },
  { id: 'werbung', label: 'Werbung, Website und Hosting', review: false },
  { id: 'buero', label: 'Büro, Porto und laufende Software', review: false },
  { id: 'gebuehren', label: 'Gebühren, Versicherungen und Beiträge', review: false },
  { id: 'miete', label: 'Betriebliche Miete und Nebenkosten', review: false },
  { id: 'reise', label: 'Geschäftsreisen und Übernachtungen', review: false },
  { id: 'sonstiges', label: 'Übrige Betriebsausgaben', review: false },
  { id: 'gwg', label: 'Geringwertige Arbeitsmittel (prüfen)', line2026: '37', review: true },
  { id: 'computer', label: 'Computer und Software (prüfen)', review: true },
  { id: 'afa', label: 'Abschreibung / Anschaffung (prüfen)', review: true },
  { id: 'fahrtkosten', label: 'Fahrtkosten / Kilometerpauschale (prüfen)', review: true },
  { id: 'homeoffice', label: 'Homeoffice / Arbeitszimmer (prüfen)', review: true },
  { id: 'verpflegung', label: 'Verpflegungsmehraufwand (prüfen)', review: true },
  { id: 'bewirtung', label: 'Bewirtung (prüfen)', review: true },
  { id: 'geschenke', label: 'Geschenke (prüfen)', review: true },
  { id: 'sonstiges_pruefen', label: 'Sonstige / teilweise abziehbare Kosten (prüfen)', review: true }
];

module.exports = categories;
