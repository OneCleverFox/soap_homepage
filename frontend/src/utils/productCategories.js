export const DRUCK3D = 'druck3d';

export const PRODUCT_CATEGORY_LABELS = {
  seife: 'Seife',
  werkstuck: 'Werkstück',
  schmuck: 'Schmuck',
  [DRUCK3D]: '3D-Druck'
};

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
export const DRUCK_ALLGEMEINE_HINWEISE = ['Nicht für den Kontakt mit Lebensmitteln bestimmt.'];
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
