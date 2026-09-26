import { useCallback, useEffect, useRef, useState } from 'react';
import { useAutoSave } from './useAutoSave.js';
import { confirmDialog } from '../components/ConfirmDialog.jsx';
import { zeigeFehler } from './useToast.js';
import { nurGeaendert, fuehreZusammen } from '../utils/nurGeaendert.js';

const ipc = () => window?.electron?.ipc;

/**
 * Auswahl, Bearbeitungsstand, Speichern, Auto-Save und Löschen für eine
 * Liste mit Editor (Szenen, Quests, Fraktionen, Sessions, Notizen).
 *
 * Vorher hatte jeder Tab dieses Gerüst von Hand, und jede View hielt eine
 * zweite, lokale Kopie des Bearbeitungsstands. Das lief auseinander: bei
 * Sessions wurde der unveränderte Stand gespeichert, bei Quests schloss
 * "Abbrechen" den Editor nicht, und jedes Speichern schrieb über den
 * Auto-Save ein zweites Mal.
 *
 * @param {{
 *   domaene: string,                 IPC-Präfix, z.B. 'quests'
 *   liste: Array<{id: number}>,
 *   setListe: Function,
 *   loeschDialog: {title: string, message: string, confirmLabel: string},
 *   aktiv?: boolean,                 Auto-Save nur im sichtbaren Reiter
 *   nachSpeichern?: () => void,      z.B. gefilterte Liste neu laden
 * }} optionen
 */
export function useEintragBearbeiten({ domaene, liste, setListe, loeschDialog, aktiv = true, nachSpeichern }) {
  const [auswahlId, setAuswahlId] = useState(null);
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  // Stand des ausgewählten Eintrags, wie er in der Datenbank liegt. Der
  // Auto-Save schreibt nur, wenn der Editor davon abweicht.
  const gespeichert = useRef(null);
  const editRef = useRef(null);
  useEffect(() => { editRef.current = edit; });

  // Vor dem Wechsel zu einem anderen Eintrag: Ungespeichertes des bisherigen
  // sofort schreiben. Der Auto-Save hält nur einen wartenden Wert — der neue
  // Eintrag verdrängte ihn, und wer innerhalb von 1,5 s weiterklickte,
  // verlor seine letzte Eingabe.
  const sichereOffenes = useCallback(() => {
    const d = editRef.current;
    if (!d?.id || !gespeichert.current || !ipc()?.invoke || JSON.stringify(d) === gespeichert.current) return;
    const patch = nurGeaendert(d, JSON.parse(gespeichert.current));
    if (Object.keys(patch).length === 0) return;
    ipc().invoke(`${domaene}:update`, { id: d.id, data: patch })
      .then(() => setListe((prev) => prev.map((e) => (e.id === d.id ? d : e))))
      .catch(zeigeFehler);
  }, [domaene, setListe]);

  const waehle = useCallback((id) => {
    sichereOffenes();
    const eintrag = id == null ? null : liste.find((e) => e.id === id) ?? null;
    setAuswahlId(eintrag ? id : null);
    setEdit(eintrag ? { ...eintrag } : null);
    gespeichert.current = eintrag ? JSON.stringify(eintrag) : null;
  }, [liste, sichereOffenes]);

  /** Neuer, noch nicht gespeicherter Eintrag mit diesen Vorgaben. */
  const neu = useCallback((vorgabe) => {
    sichereOffenes();
    setAuswahlId(null);
    setEdit(vorgabe);
    gespeichert.current = null;
  }, [sichereOffenes]);

  const aendern = useCallback((patch) => setEdit((d) => ({ ...(d || {}), ...patch })), []);

  // Liste von aussen neu geladen (Undo, Kampagnenwechsel): den Editor
  // nachziehen, wenn sich der ausgewählte Eintrag dort geändert hat.
  useEffect(() => {
    if (auswahlId == null) return;
    const eintrag = liste.find((e) => e.id === auswahlId);
    // Nicht über waehle(): der Eintrag ist weg (gelöscht, andere Kampagne),
    // sein Stand darf nirgends mehr hingeschrieben werden.
    if (!eintrag) {
      setAuswahlId(null);
      setEdit(null);
      gespeichert.current = null;
      return;
    }
    const json = JSON.stringify(eintrag);
    if (json !== gespeichert.current) {
      // Zusammenführen statt ersetzen: vorher verwarf eine Änderung der KI
      // alles, was im Editor noch nicht gespeichert war (bei Orten ohne
      // Auto-Save alles seit dem letzten Speichern).
      const alt = gespeichert.current ? JSON.parse(gespeichert.current) : eintrag;
      gespeichert.current = json;
      setEdit((d) => (d ? fuehreZusammen(d, alt, eintrag) : { ...eintrag }));
    }
  }, [liste, auswahlId]);

  const schreibe = useCallback(async (wert) => {
    // Nur Geändertes: die ganze Zeile hätte Änderungen von aussen, die
    // seit dem Öffnen dazukamen, mit dem alten Stand überschrieben.
    const patch = gespeichert.current ? nurGeaendert(wert, JSON.parse(gespeichert.current)) : wert;
    if (Object.keys(patch).length > 0) await ipc().invoke(`${domaene}:update`, { id: wert.id, data: patch });
    gespeichert.current = JSON.stringify(wert);
    setListe((prev) => prev.map((e) => (e.id === wert.id ? wert : e)));
  }, [domaene, setListe]);

  useAutoSave(edit, async (wert) => {
    if (!wert?.id || !ipc()?.invoke || JSON.stringify(wert) === gespeichert.current) return;
    setSaving(true);
    // Ohne Meldung ginge eine abgelehnte Änderung still verloren.
    try { await schreibe(wert); } catch (err) { zeigeFehler(err); } finally { setSaving(false); }
  }, { delay: 1500, enabled: aktiv });

  const speichern = useCallback(async () => {
    if (!edit || !ipc()?.invoke) return;
    setSaving(true);
    try {
      if (edit.id) {
        await schreibe(edit);
      } else {
        const id = await ipc().invoke(`${domaene}:create`, edit);
        const neuer = { ...edit, id };
        gespeichert.current = JSON.stringify(neuer);
        setListe((prev) => [...prev, neuer]);
        setAuswahlId(id);
        setEdit(neuer);
      }
      nachSpeichern?.();
    } catch (err) {
      // Vorher ohne catch: ein abgelehntes Speichern (Pflichtfeld leer,
      // DB-Fehler) blieb eine unbehandelte Ablehnung — der Knopf tat
      // scheinbar einfach nichts.
      zeigeFehler(err);
    } finally {
      setSaving(false);
    }
  }, [edit, domaene, schreibe, setListe, nachSpeichern]);

  /**
   * Einzelne Felder des ausgewählten Eintrags sofort speichern, ohne die
   * übrigen Änderungen im Editor mitzunehmen. Liste und Vergleichsstand
   * ziehen mit — sonst zeigte die Liste den alten Wert, und das nächste
   * Speichern aus ihr schriebe ihn zurück.
   */
  const speichereFelder = useCallback(async (patch) => {
    if (auswahlId == null || !ipc()?.invoke) return;
    setEdit((d) => (d ? { ...d, ...patch } : d));
    try {
      await ipc().invoke(`${domaene}:update`, { id: auswahlId, data: patch });
    } catch (err) {
      zeigeFehler(err);
      return;
    }
    if (gespeichert.current) gespeichert.current = JSON.stringify({ ...JSON.parse(gespeichert.current), ...patch });
    setListe((prev) => prev.map((e) => (e.id === auswahlId ? { ...e, ...patch } : e)));
  }, [auswahlId, domaene, setListe]);

  const loeschen = useCallback(async () => {
    if (auswahlId == null || !ipc()?.invoke) return;
    if (!(await confirmDialog({ ...loeschDialog, danger: true }))) return;
    try {
      await ipc().invoke(`${domaene}:delete`, auswahlId);
    } catch (err) {
      zeigeFehler(err);
      return;
    }
    setListe((prev) => prev.filter((e) => e.id !== auswahlId));
    waehle(null);
  }, [auswahlId, domaene, loeschDialog, setListe, waehle]);

  return { auswahlId, waehle, edit, setEdit, aendern, saving, neu, speichern, speichereFelder, loeschen };
}
