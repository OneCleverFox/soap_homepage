export const DRUCK3D = 'druck3d';
export const DEKO = 'deko';
export const BILDER = 'bilder';
export const PLOTTER = 'plotter';

export const PRODUCT_CATEGORY_LABELS = {
  seife: 'Seife',
  werkstuck: 'Werkstück',
  schmuck: 'Schmuck',
  [DRUCK3D]: '3D-Druck',
  [DEKO]: 'Deko-Unikat',
  [BILDER]: 'Bild',
  [PLOTTER]: 'Plotterarbeit'
};

// Kategorien mit fest eingegebenem Endpreis (keine Rezeptur-/Warenberechnung)
export const FIXED_PRICE_CATEGORIES = [DRUCK3D, DEKO, BILDER, PLOTTER];
// Kategorien, bei denen das Gewicht optional ist
export const OPTIONAL_WEIGHT_CATEGORIES = [DEKO, BILDER, PLOTTER];

// Richtwerte je Druckmaterial. Die Temperatur gilt als grobe Orientierung und lässt sich im Formular anpassen;
// maßgeblich ist das Datenblatt des verwendeten Filaments/Harzes.
export const DRUCK_MATERIAL_PROFILES = {
  PLA: {
    temperatur: 55,
    beschreibung: 'Gedruckt aus PLA (Polylactid), einem formstabilen Kunststoff auf pflanzlicher Basis. Maßhaltig mit sauberer Oberfläche – ideal als Dekoration im Innenbereich.',
    pflege: 'Mit einem weichen, trockenen oder leicht feuchten Tuch reinigen. Nicht in die Spülmaschine geben, nicht in Wasser einlegen und nicht dauerhaft in der Sonne oder hinter Glas lagern.',
    hinweise: ['Nicht Temperaturen über ca. 55 °C aussetzen (Verformungsgefahr, z. B. im Auto, auf Heizkörpern oder in der Spülmaschine).']
  },
  'PLA+': {
    temperatur: 60,
    beschreibung: 'Gedruckt aus PLA+ (modifiziertes PLA) – etwas zäher und schlagfester als Standard-PLA bei sauberer, maßhaltiger Oberfläche.',
    pflege: 'Mit einem weichen, trockenen oder leicht feuchten Tuch reinigen. Nicht in die Spülmaschine geben und nicht dauerhaft in der Sonne oder hinter Glas lagern.',
    hinweise: ['Nicht Temperaturen über ca. 60 °C aussetzen (Verformungsgefahr, z. B. im Auto, auf Heizkörpern oder in der Spülmaschine).']
  },
  PETG: {
    temperatur: 70,
    beschreibung: 'Gedruckt aus PETG, einem robusten, zähen und feuchtigkeitsbeständigen Kunststoff. Etwas flexibler und schlagfester als PLA.',
    pflege: 'Mit einem feuchten Tuch und mildem Reiniger abwischen. Nicht in die Spülmaschine geben.',
    hinweise: ['Nicht Temperaturen über ca. 70 °C aussetzen (Verformungsgefahr).']
  },
  ABS: {
    temperatur: 90,
    beschreibung: 'Gedruckt aus ABS, einem stabilen und hitzebeständigeren Kunststoff, der auch mechanisch belastbar ist.',
    pflege: 'Mit einem feuchten Tuch reinigen. Keine Lösungsmittel oder aggressiven Reiniger verwenden.',
    hinweise: [
      'Nicht Temperaturen über ca. 90 °C aussetzen (Verformungsgefahr).',
      'Kontakt mit Lösungsmitteln (z. B. Aceton, Nagellackentferner) vermeiden.'
    ]
  },
  ASA: {
    temperatur: 95,
    beschreibung: 'Gedruckt aus ASA, einem UV- und witterungsbeständigen Kunststoff – auch für den Außenbereich geeignet.',
    pflege: 'Mit Wasser und mildem Reiniger abwischen.',
    hinweise: ['Nicht Temperaturen über ca. 95 °C aussetzen (Verformungsgefahr).']
  },
  TPU: {
    temperatur: 70,
    beschreibung: 'Gedruckt aus TPU, einem flexiblen, gummiartigen und abriebfesten Kunststoff.',
    pflege: 'Mit einem feuchten Tuch abwischen. Nicht überdehnen oder scharf knicken.',
    hinweise: ['Nicht Temperaturen über ca. 70 °C aussetzen (Verformungsgefahr).']
  },
  Resin: {
    temperatur: 50,
    beschreibung: 'Gedruckt im Resin-Verfahren (ausgehärtetes Harz) – sehr feine Details und glatte Oberfläche.',
    pflege: 'Trocken oder leicht feucht abwischen und vor starker UV-Strahlung schützen.',
    hinweise: [
      'Nicht Temperaturen über ca. 50 °C aussetzen (Verformungsgefahr).',
      'Spröde: nicht fallen lassen, Bruchkanten können scharf sein.',
      'Nicht in den Mund nehmen. Bei Hautreizungen Kontakt vermeiden und ärztlichen Rat einholen.'
    ]
  },
  Sonstiges: { temperatur: 0, beschreibung: '', pflege: '', hinweise: [] }
};

export const DRUCK_MATERIALS = Object.keys(DRUCK_MATERIAL_PROFILES);

export const KINDER_ZIELGRUPPE = 'Nicht geeignet für Kinder unter 14 Jahren.';
export const KINDER_HINWEISE = [
  'Kein Spielzeug. Nicht geeignet für Kinder unter 14 Jahren.',
  'Kleinteile – Erstickungsgefahr!'
];
// Keines der Produkte ist lebensmittelecht (EU-VO 1935/2004): der Hinweis gehört in jede Kategorie.
export const LEBENSMITTEL_HINWEIS = 'Nicht lebensmittelecht – nicht für den direkten Kontakt mit Lebensmitteln geeignet.';
const LEBENSMITTEL_HINWEIS_ALT = 'Nicht für den Kontakt mit Lebensmitteln bestimmt.';
export const DRUCK_ALLGEMEINE_HINWEISE = [LEBENSMITTEL_HINWEIS];
export const DRUCK_VERWENDUNGSZWECK = 'Dekorations- bzw. Gebrauchsgegenstand aus dem 3D-Druck für Erwachsene.';

export const emptyDruckDetails = () => ({
  material: '',
  farbe: '',
  schichthoehe: '',
  nachbearbeitung: '',
  temperaturbestaendigkeit: '',
  nichtFuerKinder: true
});

// Überführt gespeicherte Werte in Formularwerte (leere Zahlen bleiben leer statt "0").
export const druckDetailsToForm = (details) => ({
  material: details?.material || '',
  farbe: details?.farbe || '',
  schichthoehe: details?.schichthoehe > 0 ? String(details.schichthoehe) : '',
  nachbearbeitung: details?.nachbearbeitung || '',
  temperaturbestaendigkeit: details?.temperaturbestaendigkeit > 0 ? String(details.temperaturbestaendigkeit) : '',
  nichtFuerKinder: details?.nichtFuerKinder !== false
});

// Kurzform für Produktkarten, z. B. "PLA · Schwarz".
export const druckDetailsSummary = (details) => [details?.material, details?.farbe].filter(Boolean).join(' · ');

export const formatAbmessungen = (abmessungen) => {
  const parts = [abmessungen?.laenge, abmessungen?.breite, abmessungen?.hoehe].map((value) => Number(value) || 0);
  if (!parts.some((value) => value > 0)) return '';
  return `${parts.join(' x ')} ${abmessungen?.einheit || 'cm'}`;
};

// Zeilen für die Detailseite; nur ausgefüllte Angaben werden angezeigt.
export const druckDetailsRows = (details, abmessungen) => [
  { label: 'Material', value: details?.material },
  { label: 'Farbe', value: details?.farbe },
  { label: 'Abmessungen (L x B x H)', value: formatAbmessungen(abmessungen) },
  { label: 'Schichthöhe', value: details?.schichthoehe > 0 ? `${details.schichthoehe} mm` : '' },
  { label: 'Nachbearbeitung', value: details?.nachbearbeitung },
  { label: 'Hitzebeständig bis', value: details?.temperaturbestaendigkeit > 0 ? `ca. ${details.temperaturbestaendigkeit} °C` : '' },
  { label: 'Altersempfehlung', value: details?.nichtFuerKinder === false ? '' : 'Nicht für Kinder unter 14 Jahren' }
].filter((row) => row.value);

const managedLines = () => new Set([
  ...KINDER_HINWEISE,
  ...DRUCK_ALLGEMEINE_HINWEISE,
  LEBENSMITTEL_HINWEIS_ALT,
  ...Object.values(DRUCK_MATERIAL_PROFILES).flatMap((profile) => profile.hinweise)
]);

// Setzt die automatisch verwalteten Warnhinweise neu zusammen; selbst geschriebene Zeilen bleiben erhalten.
export const composeWarnhinweise = (current, { material, nichtFuerKinder }) => {
  const managed = managedLines();
  const custom = String(current || '').split('\n').map((line) => line.trim()).filter((line) => line && !managed.has(line));
  return [
    ...(nichtFuerKinder ? KINDER_HINWEISE : []),
    ...DRUCK_ALLGEMEINE_HINWEISE,
    ...(DRUCK_MATERIAL_PROFILES[material]?.hinweise || []),
    ...custom
  ].join('\n');
};

// Ersetzt den Materialtext eines früheren Materials durch den des neuen; eigener Text bleibt erhalten.
const swapMaterialText = (current, key, material) => {
  let text = String(current || '');
  Object.values(DRUCK_MATERIAL_PROFILES).forEach((profile) => {
    if (profile[key]) text = text.split(profile[key]).join('');
  });
  const addition = DRUCK_MATERIAL_PROFILES[material]?.[key] || '';
  return [text.replace(/\n{3,}/g, '\n\n').trim(), addition].filter(Boolean).join('\n\n');
};

// GPSR-Vorbelegung beim Wechsel zur Kategorie 3D-Druck.
export const druckGpsrDefaults = (gpsr, details) => ({
  verwendungszweck: DRUCK_VERWENDUNGSZWECK,
  zielgruppe: details?.nichtFuerKinder === false ? '' : KINDER_ZIELGRUPPE,
  warnhinweise: composeWarnhinweise(gpsr?.warnhinweise, { material: details?.material, nichtFuerKinder: details?.nichtFuerKinder !== false })
});

// Material gewählt: Temperatur, Beschreibung, Pflegehinweise und Warnhinweise werden passend vorbelegt.
export const applyDruckMaterial = (form, material) => {
  const profile = DRUCK_MATERIAL_PROFILES[material];
  const details = { ...form.druckDetails, material };
  if (profile?.temperatur) details.temperaturbestaendigkeit = String(profile.temperatur);
  return {
    ...form,
    druckDetails: details,
    beschreibung: {
      ...form.beschreibung,
      lang: swapMaterialText(form.beschreibung?.lang, 'beschreibung', material),
      anwendung: swapMaterialText(form.beschreibung?.anwendung, 'pflege', material)
    },
    gpsr: {
      ...form.gpsr,
      warnhinweise: composeWarnhinweise(form.gpsr?.warnhinweise, { material, nichtFuerKinder: details.nichtFuerKinder !== false })
    }
  };
};

// Option "Nicht für Kinder geeignet": steuert Zielgruppe und die zugehörigen Warnhinweise.
export const applyNichtFuerKinder = (form, nichtFuerKinder) => ({
  ...form,
  druckDetails: { ...form.druckDetails, nichtFuerKinder },
  gpsr: {
    ...form.gpsr,
    zielgruppe: nichtFuerKinder ? KINDER_ZIELGRUPPE : (form.gpsr?.zielgruppe === KINDER_ZIELGRUPPE ? '' : form.gpsr?.zielgruppe),
    warnhinweise: composeWarnhinweise(form.gpsr?.warnhinweise, { material: form.druckDetails?.material, nichtFuerKinder })
  }
});

// ── Deko-Unikate (z. B. aus Holz, optional mit batteriebetriebener Lichterkette) ──────────────

export const DEKO_VERWENDUNGSZWECK = 'Handgefertigter Dekorationsartikel für den Innenbereich.';
export const DEKO_ALLGEMEINE_HINWEISE = [
  LEBENSMITTEL_HINWEIS,
  'Nur zur dekorativen Verwendung im Innenbereich bestimmt.',
  'Von offenem Feuer und Hitzequellen fernhalten.'
];
export const DEKO_BELEUCHTUNG_HINWEISE = [
  'Batterien außerhalb der Reichweite von Kindern aufbewahren – das Verschlucken von Batterien kann zu schweren Verletzungen führen.',
  'Nur den angegebenen Batterietyp verwenden und beim Einlegen auf die richtige Polung achten.',
  'Lichterkette bei Nichtgebrauch ausschalten und bei längerer Nichtbenutzung die Batterien entnehmen.',
  'Verbrauchte Batterien nicht in den Hausmüll geben, sondern an einer Sammelstelle abgeben.'
];

export const emptyDekoDetails = () => ({
  material: '',
  farbe: '',
  mitBeleuchtung: false,
  beleuchtung: '',
  batterietyp: '',
  batterienEnthalten: false
});

export const dekoDetailsToForm = (details) => ({
  material: details?.material || '',
  farbe: details?.farbe || '',
  mitBeleuchtung: details?.mitBeleuchtung === true,
  beleuchtung: details?.beleuchtung || '',
  batterietyp: details?.batterietyp || '',
  batterienEnthalten: details?.batterienEnthalten === true
});

// Kurzform für Produktkarten, z. B. "Holz · Natur · mit Lichterkette".
export const dekoDetailsSummary = (details) => [
  details?.material,
  details?.farbe,
  details?.mitBeleuchtung ? 'mit Lichterkette' : ''
].filter(Boolean).join(' · ');

// Zeilen für die Detailseite; nur ausgefüllte Angaben werden angezeigt.
export const dekoDetailsRows = (details, abmessungen) => {
  const licht = details?.mitBeleuchtung === true;
  return [
    { label: 'Material', value: details?.material },
    { label: 'Farbe', value: details?.farbe },
    { label: 'Abmessungen (L x B x H)', value: formatAbmessungen(abmessungen) },
    { label: 'Beleuchtung', value: licht ? (details?.beleuchtung || 'Batteriebetriebene Lichterkette') : '' },
    { label: 'Batterien', value: licht && details?.batterietyp
      ? `${details.batterietyp} – ${details?.batterienEnthalten ? 'im Lieferumfang enthalten' : 'nicht im Lieferumfang enthalten'}`
      : '' }
  ].filter((row) => row.value);
};

// Setzt die automatisch verwalteten Deko-Warnhinweise neu zusammen; selbst geschriebene Zeilen bleiben erhalten.
export const composeDekoWarnhinweise = (current, { mitBeleuchtung }) => {
  const managed = new Set([...KINDER_HINWEISE, ...DEKO_ALLGEMEINE_HINWEISE, ...DEKO_BELEUCHTUNG_HINWEISE, LEBENSMITTEL_HINWEIS_ALT]);
  const custom = String(current || '').split('\n').map((line) => line.trim()).filter((line) => line && !managed.has(line));
  return [
    ...KINDER_HINWEISE,
    ...DEKO_ALLGEMEINE_HINWEISE,
    ...(mitBeleuchtung ? DEKO_BELEUCHTUNG_HINWEISE : []),
    ...custom
  ].join('\n');
};

// GPSR-Vorbelegung beim Wechsel zur Kategorie Deko-Unikate.
export const dekoGpsrDefaults = (gpsr, details) => ({
  verwendungszweck: DEKO_VERWENDUNGSZWECK,
  zielgruppe: KINDER_ZIELGRUPPE,
  warnhinweise: composeDekoWarnhinweise(gpsr?.warnhinweise, { mitBeleuchtung: details?.mitBeleuchtung === true })
});

// Schalter "Mit Lichterkette": ergänzt bzw. entfernt die Batterie-Warnhinweise; ohne Licht entfallen die Batterieangaben.
export const applyDekoBeleuchtung = (form, mitBeleuchtung) => ({
  ...form,
  dekoDetails: {
    ...form.dekoDetails,
    mitBeleuchtung,
    ...(mitBeleuchtung ? {} : { beleuchtung: '', batterietyp: '', batterienEnthalten: false })
  },
  gpsr: {
    ...form.gpsr,
    warnhinweise: composeDekoWarnhinweise(form.gpsr?.warnhinweise, { mitBeleuchtung })
  }
});

// ── Bilder (Originale oder Drucke) ─────────────────────────────────────────────────────────

export const BILD_VERWENDUNGSZWECK = 'Bild zur Dekoration trockener Innenräume (zum Aufhängen bzw. Aufstellen).';
export const BILD_ZIELGRUPPE = 'Dekorationsartikel für Erwachsene – kein Spielzeug.';
export const BILD_ALLGEMEINE_HINWEISE = [
  'Kein Spielzeug.',
  'Nur zur dekorativen Verwendung in trockenen Innenräumen bestimmt.',
  'Vor direkter Sonneneinstrahlung, Feuchtigkeit und Hitzequellen schützen – Farben können sonst verblassen oder sich verändern.',
  'Zum Aufhängen ein für Wand und Gewicht geeignetes Befestigungsmaterial verwenden.'
];
export const BILD_GLAS_HINWEISE = [
  'Glas ist zerbrechlich – bei Bruch Verletzungsgefahr durch Scherben. Vorsichtig transportieren und aufhängen.'
];
export const BILD_FARBHINWEIS = 'Farben können je nach Bildschirm leicht vom Original abweichen.';
export const BILD_RECHTE_TEXT = 'Ich besitze die Urheber- und Nutzungsrechte am Motiv (eigenes Werk oder Lizenz). Es zeigt keine erkennbaren Personen, Marken, Logos oder geschützten Figuren ohne Erlaubnis.';

export const emptyBildDetails = () => ({
  bildart: 'original',
  technik: '',
  untergrund: '',
  motiv: '',
  auflage: '',
  entstehungsjahr: '',
  signiert: false,
  gerahmt: false,
  rahmen: '',
  mitGlas: false,
  aufhaengung: '',
  rechteBestaetigt: false
});

export const bildDetailsToForm = (details) => ({
  bildart: details?.bildart === 'druck' ? 'druck' : 'original',
  technik: details?.technik || '',
  untergrund: details?.untergrund || '',
  motiv: details?.motiv || '',
  auflage: details?.auflage || '',
  entstehungsjahr: details?.entstehungsjahr ? String(details.entstehungsjahr) : '',
  signiert: details?.signiert === true,
  gerahmt: details?.gerahmt === true,
  rahmen: details?.rahmen || '',
  mitGlas: details?.mitGlas === true,
  aufhaengung: details?.aufhaengung || '',
  rechteBestaetigt: details?.rechteBestaetigt === true
});

const bildartText = (details) => (details?.bildart === 'druck'
  ? `Druck${details?.auflage ? ` (${details.auflage})` : ''}`
  : 'Original (Unikat)');

// Kurzform für Produktkarten, z. B. "Original · Acryl auf Leinwand · gerahmt".
export const bildDetailsSummary = (details) => [
  details?.bildart === 'druck' ? 'Druck' : 'Original',
  [details?.technik, details?.untergrund].filter(Boolean).join(' auf '),
  details?.gerahmt ? 'gerahmt' : ''
].filter(Boolean).join(' · ');

// Bilder: Maße als Breite x Höhe (x Tiefe); die Tiefe steht im gemeinsamen Feld "laenge" und ist optional.
export const formatBildMasse = (abmessungen) => {
  const [breite, hoehe, tiefe] = [abmessungen?.breite, abmessungen?.hoehe, abmessungen?.laenge].map((value) => Number(value) || 0);
  if (!(breite > 0 && hoehe > 0)) return '';
  return `${[breite, hoehe, ...(tiefe > 0 ? [tiefe] : [])].join(' x ')} ${abmessungen?.einheit || 'cm'}`;
};

// Zeilen für die Detailseite; nur ausgefüllte Angaben werden angezeigt.
export const bildDetailsRows = (details, abmessungen) => [
  { label: 'Art', value: bildartText(details) },
  { label: 'Technik', value: details?.technik },
  { label: 'Malgrund / Material', value: details?.untergrund },
  { label: 'Motiv', value: details?.motiv },
  { label: Number(abmessungen?.laenge) > 0 ? 'Maße (B x H x T)' : 'Maße (B x H)', value: formatBildMasse(abmessungen) },
  { label: 'Rahmen', value: details?.gerahmt ? `${details?.rahmen || 'gerahmt'}${details?.mitGlas ? ', mit Glas' : ''}` : 'ungerahmt' },
  { label: 'Aufhängung', value: details?.aufhaengung },
  { label: 'Signiert', value: details?.signiert ? 'Ja, vom Künstler signiert' : '' },
  { label: 'Entstehungsjahr', value: details?.entstehungsjahr ? String(details.entstehungsjahr) : '' },
  { label: 'Hinweis', value: BILD_FARBHINWEIS }
].filter((row) => row.value);

// Setzt die automatisch verwalteten Bild-Warnhinweise neu zusammen; selbst geschriebene Zeilen bleiben erhalten.
// Hinweise anderer Kategorien (Kinder, Lebensmittel, Batterien …) werden dabei entfernt.
export const composeBildWarnhinweise = (current, { mitGlas }) => {
  const managed = new Set([
    ...managedLines(), ...DEKO_ALLGEMEINE_HINWEISE, ...DEKO_BELEUCHTUNG_HINWEISE, ...BILD_ALLGEMEINE_HINWEISE, ...BILD_GLAS_HINWEISE
  ]);
  const custom = String(current || '').split('\n').map((line) => line.trim()).filter((line) => line && !managed.has(line));
  return [...BILD_ALLGEMEINE_HINWEISE, ...(mitGlas ? BILD_GLAS_HINWEISE : []), ...custom].join('\n');
};

// GPSR-Vorbelegung beim Wechsel zur Kategorie Bilder.
export const bildGpsrDefaults = (gpsr, details) => ({
  verwendungszweck: BILD_VERWENDUNGSZWECK,
  zielgruppe: BILD_ZIELGRUPPE,
  warnhinweise: composeBildWarnhinweise(gpsr?.warnhinweise, { mitGlas: details?.gerahmt === true && details?.mitGlas === true })
});

// Schalter "Gerahmt" bzw. "Mit Glas": ohne Rahmen entfallen Rahmen und Glas; der Glas-Hinweis wird ergänzt bzw. entfernt.
export const applyBildRahmen = (form, { gerahmt = form.bildDetails?.gerahmt, mitGlas = form.bildDetails?.mitGlas } = {}) => {
  const glas = gerahmt === true && mitGlas === true;
  return {
    ...form,
    bildDetails: { ...form.bildDetails, gerahmt: gerahmt === true, mitGlas: glas, ...(gerahmt ? {} : { rahmen: '' }) },
    gpsr: { ...form.gpsr, warnhinweise: composeBildWarnhinweise(form.gpsr?.warnhinweise, { mitGlas: glas }) }
  };
};
