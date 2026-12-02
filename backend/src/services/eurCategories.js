const categories = [
  { id: 'rohstoffe', label: 'Waren, Roh- und Hilfsstoffe', line2026: '29', review: false },
  { id: 'fremdleistungen', label: 'Bezogene Fremdleistungen', line2026: '30', review: false },
  { id: 'verpackung_versand', label: 'Verpackung und Versand', review: false },
  { id: 'werbung', label: 'Werbung, Website und Hosting', review: false },
  { id: 'buero', label: 'Büro, Porto und laufende Software', review: false },
  { id: 'gebuehren', label: 'Gebühren, Versicherungen und Beiträge', review: false },
  { id: 'miete', label: 'Betriebliche Miete und Nebenkosten', review: false },
  { id: 'stromkosten', label: 'Stromkosten', review: false },
  { id: 'reise', label: 'Geschäftsreisen und Übernachtungen', review: false },
  { id: 'sonstiges', label: 'Übrige Betriebsausgaben', review: false },
  { id: 'gwg', label: 'Geringwertige Arbeitsmittel', line2026: '37', review: false, manualDeduction: true },
  { id: 'computer', label: 'Computer und Software', review: false, manualDeduction: true },
  { id: 'afa', label: 'Abschreibung / Anschaffung', review: false, manualDeduction: true },
  { id: 'fahrtkosten', label: 'Fahrtkosten / Kilometerpauschale (prüfen)', review: true },
  { id: 'homeoffice', label: 'Homeoffice / Arbeitszimmer', review: false, manualDeduction: true },
  { id: 'verpflegung', label: 'Verpflegungsmehraufwand', review: false, manualDeduction: true },
  { id: 'bewirtung', label: 'Bewirtung', review: false, manualDeduction: true },
  { id: 'geschenke', label: 'Geschenke', review: false, manualDeduction: true },
  { id: 'sonstiges_pruefen', label: 'Sonstige / teilweise abziehbare Kosten', review: false, manualDeduction: true }
];

module.exports = categories;
