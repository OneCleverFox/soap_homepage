// „Was steht an?“ – verdichtet Bestellungen, Lager, Verkäufe und Verwaltung zu einer priorisierten Aufgabenliste.
// Reine Funktionen ohne Datenbankzugriff; die Daten sammelt die Route /api/dashboard/aufgaben.

const TAG_MS = 24 * 60 * 60 * 1000;
const PRIO_RANG = { hoch: 0, mittel: 1, niedrig: 2 };
// Verkaufstempo aus den letzten 12 Monaten (kleiner Betrieb: 90 Tage wären zu wenig Daten);
// Nachproduktion zielt auf etwa zwei Monate Reichweite.
const VERKAUFS_ZEITRAUM_TAGE = 365;
const ZIEL_REICHWEITE_TAGE = 60;
const KNAPP_REICHWEITE_TAGE = 21;
const KATEGORIEN_OHNE_NACHPRODUKTION = ['seife'];

const normName = (name) => String(name || '').toLowerCase().trim();
const tageSeit = (datum, jetzt) => (datum ? Math.floor((jetzt - new Date(datum).getTime()) / TAG_MS) : 0);
const namensListe = (namen, max = 3) => namen.length <= max ? namen.join(', ') : `${namen.slice(0, max).join(', ')} und ${namen.length - max} weitere`;

// verkaeufe: [{ productId, sku, name, menge, letzterVerkauf }] – Zuordnung über Produkt-ID, dann Artikelnummer, dann Name.
// Liefert alle aktiven Produkte mit Verkäufen; vorschlag > 0 heißt „nachproduzieren“.
function berechneNachproduktion(aktiveProdukte, bestaende, verkaeufe) {
  const bestandMap = new Map(bestaende.filter((b) => b.artikelId).map((b) => [b.artikelId.toString(), b]));
  const produktIds = new Set(aktiveProdukte.map((p) => p._id.toString()));
  const idNachSku = new Map(aktiveProdukte.filter((p) => p.article_number).map((p) => [normName(p.article_number), p._id.toString()]));
  const idNachName = new Map(aktiveProdukte.map((p) => [normName(p.name), p._id.toString()]));
  const absatz = new Map();
  for (const v of verkaeufe) {
    const pid = v.productId ? v.productId.toString() : '';
    const id = (produktIds.has(pid) && pid) || idNachSku.get(normName(v.sku)) || idNachName.get(normName(v.name));
    if (!id) continue;
    const eintrag = absatz.get(id) || { menge: 0, letzterVerkauf: null };
    eintrag.menge += Number(v.menge) || 0;
    if (v.letzterVerkauf && (!eintrag.letzterVerkauf || new Date(v.letzterVerkauf) > new Date(eintrag.letzterVerkauf))) eintrag.letzterVerkauf = v.letzterVerkauf;
    absatz.set(id, eintrag);
  }

  return aktiveProdukte
    .filter((p) => !KATEGORIEN_OHNE_NACHPRODUKTION.includes(p.kategorie || 'seife'))
    .map((p) => {
      const id = p._id.toString();
      const bestand = bestandMap.get(id);
      const aktuell = Number(bestand?.menge) || 0;
      const mindestbestand = Number(bestand?.mindestbestand) || 2;
      const { menge: verkauft, letzterVerkauf } = absatz.get(id) || { menge: 0, letzterVerkauf: null };
      const proTag = verkauft / VERKAUFS_ZEITRAUM_TAGE;
      const reichweiteTage = proTag > 0 ? Math.floor(aktuell / proTag) : null;
      const zielbestand = Math.max(mindestbestand, Math.ceil(proTag * ZIEL_REICHWEITE_TAGE));
      let dringlichkeit = 'ok';
      if (aktuell === 0) dringlichkeit = 'ausverkauft';
      else if (aktuell < mindestbestand || reichweiteTage < KNAPP_REICHWEITE_TAGE) dringlichkeit = 'knapp';
      else if (reichweiteTage < ZIEL_REICHWEITE_TAGE) dringlichkeit = 'bald';
      return {
        _id: p._id,
        name: p.name,
        kategorie: p.kategorie || 'seife',
        bestand: aktuell,
        mindestbestand,
        verkauft,
        letzterVerkauf,
        reichweiteTage,
        vorschlag: Math.max(0, zielbestand - aktuell),
        dringlichkeit
      };
    })
    .filter((p) => p.verkauft > 0)
    .sort((a, b) => {
      const rang = { ausverkauft: 0, knapp: 1, bald: 2, ok: 3 };
      return rang[a.dringlichkeit] - rang[b.dringlichkeit] || b.verkauft - a.verkauft;
    });
}

// Materialien: { typ, bezeichnung, bestand, mindestbestand, maximalbestand?, einheit, lieferant?, produktlink? }
function berechneEinkaufsliste(materialien) {
  return materialien
    .filter((m) => Number(m.mindestbestand) > 0 && (Number(m.bestand) || 0) <= Number(m.mindestbestand))
    .map((m) => {
      const bestand = Number(m.bestand) || 0;
      const ziel = Number(m.maximalbestand) > Number(m.mindestbestand) ? Number(m.maximalbestand) : Number(m.mindestbestand) * 2;
      return { ...m, bestand, vorschlag: Math.max(0, Math.ceil(ziel - bestand)), leer: bestand <= 0 };
    })
    .sort((a, b) => Number(b.leer) - Number(a.leer) || (a.bestand / a.mindestbestand) - (b.bestand / b.mindestbestand));
}

function erstelleAufgaben(daten, jetzt = Date.now()) {
  const aufgaben = [];
  const add = (aufgabe) => aufgaben.push(aufgabe);
  const b = daten.bestellungen || {};

  if (b.zuVersenden?.anzahl) {
    add({ id: 'versenden', prioritaet: 'hoch', bereich: 'Bestellungen', titel: `${b.zuVersenden.anzahl} Bestellung(en) versenden`,
      details: `Verpackt und bereit – älteste wartet seit ${tageSeit(b.zuVersenden.aeltestes, jetzt)} Tag(en).`, link: '/admin/bestellungen?status=verpackt' });
  }
  if (b.zuVerpacken?.anzahl) {
    add({ id: 'verpacken', prioritaet: 'hoch', bereich: 'Bestellungen', titel: `${b.zuVerpacken.anzahl} bezahlte Bestellung(en) verpacken`,
      details: `Kunde hat bezahlt – älteste seit ${tageSeit(b.zuVerpacken.aeltestes, jetzt)} Tag(en).`, link: '/admin/bestellungen?status=bezahlt' });
  }
  if (b.neu?.anzahl) {
    const alter = tageSeit(b.neu.aeltestes, jetzt);
    add({ id: 'neu', prioritaet: alter >= 2 ? 'hoch' : 'mittel', bereich: 'Bestellungen', titel: `${b.neu.anzahl} neue Bestellung(en) prüfen und bestätigen`,
      details: `Älteste ist ${alter} Tag(e) alt.`, link: '/admin/bestellungen?status=neu' });
  }
  if (daten.widerrufe) {
    add({ id: 'widerruf', prioritaet: 'hoch', bereich: 'Kunden', titel: `${daten.widerrufe} Widerruf(e) bearbeiten`,
      details: 'Erstattung muss innerhalb von 14 Tagen nach Eingang erfolgen.', link: '/admin/widerruf' });
  }
  if (daten.anfragen?.anzahl) {
    const alter = tageSeit(daten.anfragen.aeltestes, jetzt);
    add({ id: 'anfragen', prioritaet: alter >= 2 ? 'hoch' : 'mittel', bereich: 'Kunden', titel: `${daten.anfragen.anzahl} Anfrage(n) beantworten`,
      details: `Älteste wartet seit ${alter} Tag(en).`, link: '/admin/anfragen' });
  }

  const nachproduktion = daten.nachproduktion || [];
  const ausverkauft = nachproduktion.filter((p) => p.dringlichkeit === 'ausverkauft');
  const knapp = nachproduktion.filter((p) => p.dringlichkeit === 'knapp');
  if (ausverkauft.length) {
    add({ id: 'bestseller-ausverkauft', prioritaet: 'hoch', bereich: 'Produktion', titel: `${ausverkauft.length} verkaufte(s) Produkt(e) ausverkauft – nachproduzieren`,
      details: namensListe(ausverkauft.map((p) => p.name)), link: '/admin/lager' });
  }
  if (knapp.length) {
    add({ id: 'bestseller-knapp', prioritaet: 'mittel', bereich: 'Produktion', titel: `${knapp.length} verkaufte(s) Produkt(e) werden knapp`,
      details: namensListe(knapp.map((p) => `${p.name} (${p.bestand} Stk.)`)), link: '/admin/lager' });
  }

  const einkauf = daten.einkaufsliste || [];
  if (einkauf.length) {
    const leer = einkauf.filter((m) => m.leer).length;
    add({ id: 'einkauf', prioritaet: leer ? 'hoch' : 'mittel', bereich: 'Einkauf', titel: `${einkauf.length} Material(ien) nachbestellen`,
      details: namensListe(einkauf.map((m) => m.bezeichnung)) + (leer ? ` – ${leer} davon leer` : ''), link: '/admin/rohstoffe' });
  }

  if (daten.rechnungen?.ueberfaellig) {
    add({ id: 'ueberfaellig', prioritaet: 'mittel', bereich: 'Finanzen', titel: `${daten.rechnungen.ueberfaellig} überfällige Rechnung(en) anmahnen`,
      details: 'Zahlungsziel überschritten.', link: '/admin/invoice-list?status=overdue' });
  }
  if (b.unbezahlt?.anzahl) {
    add({ id: 'unbezahlt', prioritaet: 'mittel', bereich: 'Finanzen', titel: `${b.unbezahlt.anzahl} bestätigte Bestellung(en) seit über 7 Tagen unbezahlt`,
      details: 'Zahlungserinnerung senden oder stornieren.', link: '/admin/bestellungen?status=bestaetigt' });
  }
  if (daten.geschaeftsjahr && !daten.geschaeftsjahr.vorjahrAbgeschlossen) {
    add({ id: 'jahresabschluss', prioritaet: 'mittel', bereich: 'Finanzen', titel: `Geschäftsjahr ${daten.geschaeftsjahr.vorjahr} abschließen`,
      details: 'Belege prüfen, EÜR exportieren und das Jahr schließen (Abgabe der Steuererklärung bis 31. Juli).', link: '/admin/einnahmen-ueberschuss-rechnung' });
  }
  if (daten.rechnungen?.entwuerfe) {
    add({ id: 'entwuerfe', prioritaet: 'niedrig', bereich: 'Finanzen', titel: `${daten.rechnungen.entwuerfe} Rechnungsentwurf/-entwürfe abschließen`,
      details: 'Entwürfe zählen nicht im Umsatz, solange sie nicht versendet oder bezahlt sind.', link: '/admin/invoice-list?status=draft' });
  }

  if (daten.produkteOhneBestand) {
    add({ id: 'ohne-bestand', prioritaet: 'niedrig', bereich: 'Produktion', titel: `${daten.produkteOhneBestand} aktive(s) Produkt(e) ohne Bestand`,
      details: 'Im Shop nicht lieferbar – produzieren und im Lager buchen oder deaktivieren.', link: '/admin/lager' });
  }
  if (daten.sumupAenderungen) {
    add({ id: 'sumup', prioritaet: 'niedrig', bereich: 'Verkauf', titel: 'SumUp-Kasse aktualisieren',
      details: `${daten.sumupAenderungen} Produktänderung(en) seit dem letzten Export.`, link: '/admin/portfolio' });
  }
  if (daten.dokumenteOffen) {
    add({ id: 'dokumente', prioritaet: 'niedrig', bereich: 'Rechtliches', titel: `${daten.dokumenteOffen} Pflichtdokument(e) noch nicht abgeschlossen`,
      details: 'GPSR-/Lieferantenunterlagen vervollständigen.', link: '/admin-dokumente/ausgefuellt' });
  }

  return aufgaben.sort((x, y) => PRIO_RANG[x.prioritaet] - PRIO_RANG[y.prioritaet]);
}

module.exports = { berechneNachproduktion, berechneEinkaufsliste, erstelleAufgaben };
