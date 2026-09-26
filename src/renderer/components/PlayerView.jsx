// Spieler-Ansicht für das zweite Fenster (Beamer oder zweiter Monitor).
//
// Zeigt bewusst NUR, was die Gruppe sehen darf. Die Trennung steckt schon
// im Schema: story_scenes.dm_notes, locations.secrets und factions.secrets
// sind spielleitungsseitig und tauchen hier nirgends auf. Gegner-LP werden
// als grober Balken statt als Zahl gezeigt.
//
// Aktualisiert wird auf Zuruf: der Hauptprozess schickt
// 'spieler:aktualisieren', sobald ein schreibender IPC-Kanal durchgelaufen
// ist. Das geschieht dort zentral beim Registrieren der Handler, nicht
// von Hand je Schreibpfad — vergessen kann man es also nicht.
//
// Die Abfrage im Takt bleibt trotzdem, nur viel langsamer, als Netz für
// Änderungen an der Datenbank, die an der IPC-Schicht vorbeigehen.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SafeMarkdown from './SafeMarkdown.jsx';
import { useT } from '../hooks/useT.js';
import { useSystemTheme, resolveTheme } from '../hooks/useSystemTheme.js';
import { leseHandout } from '../utils/handout.js';
import { leseNebel, istAufgedeckt } from '../../shared/fog.js';
import { zeichneNebel } from '../utils/fogCanvas.js';
import { useBildUrl } from '../hooks/useBildUrl.js';
import { KALENDER_META_KEY, leseKalender, beschreibeZeit } from '../../shared/kalender.js';
import { stimmungVon } from '../../shared/stimmung.js';
import { SICHERHEIT_META_KEY, leseSicherheit } from '../../shared/sicherheit.js';
import { BEGABUNGEN, geistesblitzMax, geistesblitzRest } from '../../shared/regelwerk.js';
import '../styles/player.css';

// Nur noch Sicherheitsnetz: der Normalfall ist die Benachrichtigung.
const ABFRAGE_INTERVALL_MS = 15000;

/** Grobe LP-Stufe statt exakter Zahl — die Gruppe soll schätzen, nicht rechnen. */
function hpStufe(aktuell, max) {
  if (!max || max <= 0) return { klasse: 'unbekannt', anteil: 0 };
  const anteil = Math.max(0, Math.min(1, aktuell / max));
  if (anteil <= 0) return { klasse: 'ko', anteil: 0 };
  if (anteil <= 0.33) return { klasse: 'kritisch', anteil };
  if (anteil <= 0.66) return { klasse: 'verwundet', anteil };
  return { klasse: 'wohlauf', anteil };
}

export default function PlayerView() {
  const t = useT();
  const systemTheme = useSystemTheme();

  const [szene, setSzene] = useState(null);
  const [kampf, setKampf] = useState(null);
  const [marker, setMarker] = useState([]);
  const [kartenBild, setKartenBild] = useState(null);
  const [kampagne, setKampagne] = useState('');
  const [handout, setHandout] = useState(null);
  const [nebel, setNebel] = useState({ enabled: false, ops: [] });
  const [kalender, setKalender] = useState(null);
  const [gruppe, setGruppe] = useState([]);
  const [xKarte, setXKarte] = useState(false);
  const [seitenverhaeltnis, setSeitenverhaeltnis] = useState(0);
  const nebelCanvasRef = useRef(null);
  // Zuletzt gelesener Nebel als Text: jede Änderung irgendwo in der App lädt
  // die Ansicht neu, und ein frisch geparster Nebel ist immer ein neues
  // Objekt — der ganze Nebel wurde dann jedes Mal neu gezeichnet.
  const nebelRohRef = useRef(null);
  // Verweise ("bild:<id>") oder ältere Dateipfade; siehe useBildUrl.
  const kartenBildUrl = useBildUrl(kartenBild);
  const handoutBild = useBildUrl(handout?.imagePath || null);
  // Porträts sind optional (Einstellungen → Darstellung). Sie werden je
  // Teilnehmer nur einmal geholt und gemerkt — die Ansicht fragt im
  // Sekundentakt ab, ein Bild je Runde wäre Unfug.
  const [zeigePortraits, setZeigePortraits] = useState(false);
  // Beamer-Darstellung, getrennt vom Fenster der Spielleitung.
  const [anzeige, setAnzeige] = useState({ skala: 100, kontrast: false });
  const [portraits, setPortraits] = useState({});

  const laden = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    const hole = (kanal, ...args) => api.invoke(kanal, ...args).catch(() => null);

    const [szenen, orte, kampfStand, karten, aktiveKarte, name, blatt, kalenderRoh, chars, sicherheitRoh] = await Promise.all([
      hole('story:getAll'),
      hole('locations:getAll'),
      hole('combat:load'),
      hole('maps:getAll'),
      hole('meta:get', 'activeMapId'),
      hole('campaign:getActive'),
      hole('meta:get', 'playerHandout'),
      hole('meta:get', KALENDER_META_KEY),
      hole('characters:getAll'),
      hole('meta:get', SICHERHEIT_META_KEY),
    ]);
    // Die Karte, die die Spielleitung freigegeben hat — nie eine andere,
    // auch wenn sie gerade eine zweite vorbereitet.
    const karte = Array.isArray(karten) ? karten.find((k) => k.id === Number(aktiveKarte)) ?? null : null;

    const aktiv = Array.isArray(szenen) ? szenen.find((s) => s.status === 'Aktiv') : null;
    setSzene(aktiv || null);
    setMarker(karte && Array.isArray(orte)
      // Nur Orte, die die Gruppe kennt (Schalter "Den Spielern bekannt") — der
      // Marker samt Namen verriete sonst etwa ein geheimes Versteck.
      ? orte.filter((o) => o.bekannt && o.map_id === karte.id && o.marker_x != null && o.marker_y != null)
      : []);
    setKampf(kampfStand?.phase === 'combat' ? kampfStand : null);
    setKartenBild(karte?.image_path || null);
    setKampagne(typeof name === 'string' ? name : '');
    setHandout(leseHandout(blatt));
    const nebelRoh = karte?.fog ?? null;
    if (nebelRoh !== nebelRohRef.current) {
      nebelRohRef.current = nebelRoh;
      setNebel(leseNebel(nebelRoh));
    }
    setKalender(leseKalender(kalenderRoh));
    setXKarte(leseSicherheit(sicherheitRoh).xKarte);
    // Nur Spielercharaktere, die überhaupt Geistesblitzpunkte haben.
    setGruppe((Array.isArray(chars) ? chars : [])
      .filter((c) => c.is_player_character !== 0)
      .map((c) => ({ id: c.id, name: c.name, max: geistesblitzMax(c.begabungen), rest: geistesblitzRest(c.begabungen, c.geistesblitz_verbraucht) }))
      .filter((c) => BEGABUNGEN.some((b) => c.max[b] > 0)));
  }, []);

  useEffect(() => {
    if (nebel.enabled) zeichneNebel(nebelCanvasRef.current, nebel.ops, seitenverhaeltnis);
  }, [nebel, seitenverhaeltnis, kartenBildUrl]);

  // Unter dem Nebel liegende Orte verraten sich sonst durch ihren Marker.
  // Solange das Bild nicht geladen ist, fehlt das Seitenverhältnis — dann
  // lieber keinen Marker zeigen als einen verdeckten.
  const sichtbareMarker = nebel.enabled
    ? (seitenverhaeltnis > 0 ? marker.filter((m) => istAufgedeckt(nebel.ops, m.marker_x, m.marker_y, seitenverhaeltnis)) : [])
    : marker;

  // Farbschema der Spielleitung übernehmen, damit beide Fenster gleich
  // aussehen. Muss nachladbar sein, nicht nur einmal beim Öffnen: sonst
  // bleibt ein laufendes Spielerfenster auf dem Schema von vorhin stehen,
  // wenn die Spielleitung mitten in der Sitzung umstellt.
  const ladeDarstellung = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    const res = await api.invoke('settings:get').catch(() => null);
    if (!res) return;
    document.documentElement.setAttribute('data-palette', res?.ui?.palette || 'standard');
    document.documentElement.setAttribute('data-theme', resolveTheme(res?.ui?.theme, systemTheme));
    setZeigePortraits(Boolean(res?.ui?.playerPortraits));
    setAnzeige({ skala: Number(res?.ui?.playerScale) || 100, kontrast: Boolean(res?.ui?.playerContrast) });
  }, [systemTheme]);

  useEffect(() => {
    let gestoppt = false;
    const tick = () => {
      if (gestoppt) return;
      void laden();
      void ladeDarstellung();
    };
    tick();

    // Auf Zuruf sofort, im Takt nur als Netz. Porträts neu holen, wenn sich
    // eins geändert hat: sie sind nach "Typ:Nummer" gemerkt, und die zeigte
    // sonst weiter das alte Bild.
    const api = window?.electron?.ipc;
    const abbestellen = api?.on?.('spieler:aktualisieren', (_e, grund) => {
      if (/^(portrait:|wiki:imageImport)/.test(String(grund ?? ''))) setPortraits({});
      tick();
    });
    // Andere Kampagne: dieselben Nummern sind andere Figuren.
    const abbestellenWechsel = api?.on?.('campaign:switched', () => { setPortraits({}); tick(); });
    const timer = setInterval(tick, ABFRAGE_INTERVALL_MS);

    return () => {
      gestoppt = true;
      clearInterval(timer);
      if (typeof abbestellen === 'function') abbestellen();
      if (typeof abbestellenWechsel === 'function') abbestellenWechsel();
    };
  }, [laden, ladeDarstellung]);

  // useMemo, damit der Nachlade-Effekt unten nicht bei jedem Render neu
  // läuft: die Liste wird bei jeder Aktualisierung frisch aus der DB gebaut.
  const teilnehmer = useMemo(
    () => (Array.isArray(kampf?.participants) ? kampf.participants : []),
    [kampf],
  );

  // Fehlende Bilder nachladen — nur die fehlenden, und nur einmal.
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke || !zeigePortraits || teilnehmer.length === 0) return undefined;

    const fehlend = teilnehmer
      .map((p) => ({ type: p.isPlayer ? 'character' : 'npc', id: p.id }))
      .filter((e) => portraits[`${e.type}:${e.id}`] === undefined);
    if (fehlend.length === 0) return undefined;

    let veraltet = false;
    api.invoke('portrait:getMany', fehlend)
      .then((gefunden) => {
        if (veraltet) return;
        // Auch die Nicht-Treffer merken (als null), sonst fragt die
        // Ansicht alle zwei Sekunden erneut nach Bildern, die es nicht gibt.
        const naechste = {};
        for (const e of fehlend) {
          const schluessel = `${e.type}:${e.id}`;
          naechste[schluessel] = gefunden?.[schluessel] ?? null;
        }
        setPortraits((bisher) => ({ ...bisher, ...naechste }));
      })
      .catch(() => {});
    return () => { veraltet = true; };
  }, [zeigePortraits, teilnehmer, portraits]);

  return (
    <div
      className={`player-root ${stimmungVon(szene?.mood) ? `player-mood--${stimmungVon(szene?.mood)}` : ''} ${anzeige.kontrast ? 'player-kontrast' : ''}`}
      style={{ '--player-skala': anzeige.skala / 100 }}
    >
      {/* X-Karte: über allem, bis die Spielleitung sie aufhebt. */}
      {xKarte && (
        <div className="player-xkarte" role="alert">
          <span className="player-xkarte-x" aria-hidden="true">✕</span>
          <p>{t('playerXCard')}</p>
        </div>
      )}
      <header className="player-header">
        <span className="player-title">{t('playerTitle')}</span>
        {kalender?.enabled && <span className="player-zeit">{beschreibeZeit(kalender, t)}</span>}
        {kampagne && <span className="player-campaign">{kampagne}</span>}
      </header>

      <div className="player-body">
        <section className="player-scene">
          {/* Ein gezeigtes Handout hat Vorrang vor der laufenden Szene:
              die Spielleitung hat es bewusst hergezeigt. */}
          {handout ? (
            <>
              {handout.title && <h1 className="player-scene-title">{handout.title}</h1>}
              {handoutBild && (
                <img
                  src={handoutBild}
                  alt={handout.title || t('playerHandoutAlt')}
                  className="player-handout-image"
                />
              )}
              {handout.text && (
                <div className="player-scene-text">
                  <SafeMarkdown>{handout.text}</SafeMarkdown>
                </div>
              )}
            </>
          ) : szene ? (
            <>
              <h1 className="player-scene-title">{szene.title}</h1>
              {szene.description ? (
                <div className="player-scene-text">
                  <SafeMarkdown>{szene.description}</SafeMarkdown>
                </div>
              ) : (
                <p className="player-placeholder">{t('playerNoDescription')}</p>
              )}
            </>
          ) : (
            <p className="player-placeholder">{t('playerNoScene')}</p>
          )}
        </section>

        <aside className="player-side">
          {kartenBildUrl && (
            <div className="player-map">
              <img
                src={kartenBildUrl}
                alt={t('playerMapAlt')}
                className="player-map-image"
                onLoad={(e) => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                  if (w > 0) setSeitenverhaeltnis(h / w);
                }}
              />
              {nebel.enabled && <canvas ref={nebelCanvasRef} className="player-map-fog" aria-hidden="true" />}
              {sichtbareMarker.map((m) => (
                <span
                  key={m.id}
                  className="player-map-marker"
                  style={{ left: `${m.marker_x * 100}%`, top: `${m.marker_y * 100}%` }}
                  title={m.name}
                />
              ))}
            </div>
          )}

          {gruppe.length > 0 && (
            <div className="player-combat player-gbp">
              <h2 className="player-combat-title">{t('playerGbpTitle')}</h2>
              <ul className="player-combat-list">
                {gruppe.map((c) => (
                  <li key={c.id} className="player-combat-row">
                    <span className="player-combat-name">{c.name}</span>
                    <span className="player-combat-hp">
                      {BEGABUNGEN.filter((b) => c.max[b] > 0).map((b) => `${t(`skill${b}`)} ${c.rest[b]}/${c.max[b]}`).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {teilnehmer.length > 0 && (
            <div className="player-combat">
              <h2 className="player-combat-title">
                {t('playerCombatRound', { n: kampf?.round ?? 1 })}
              </h2>
              <ol className="player-combat-list">
                {teilnehmer.map((p, idx) => {
                  const { klasse, anteil } = hpStufe(p.hp_current, p.hp_max);
                  const amZug = idx === (kampf?.currentTurnIndex ?? 0);
                  return (
                    <li
                      key={`${p.isPlayer}-${p.id}`}
                      className={`player-combat-row ${amZug ? 'is-active' : ''}`}
                    >
                      {zeigePortraits && (
                        portraits[`${p.isPlayer ? 'character' : 'npc'}:${p.id}`] ? (
                          <img
                            className="player-combat-portrait"
                            src={portraits[`${p.isPlayer ? 'character' : 'npc'}:${p.id}`]}
                            alt=""
                          />
                        ) : (
                          <span className="player-combat-portrait player-combat-portrait--leer" aria-hidden="true" />
                        )
                      )}
                      <span className="player-combat-name">{p.name}</span>
                      {/* Spielerfiguren mit Zahl, Gegner nur als Balken:
                          die genauen LP eines Gegners bleiben verdeckt. */}
                      {p.isPlayer ? (
                        <span className="player-combat-hp">{p.hp_current}/{p.hp_max}</span>
                      ) : (
                        <span className={`player-combat-bar is-${klasse}`}>
                          <span className="player-combat-bar-fill" style={{ width: `${anteil * 100}%` }} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
