// Hotkey-Konfiguration in den Settings.
// Erlaubt dem User, Ctrl+F, Ctrl+K, Ctrl+Z neu zu belegen.

import React, { useState, useEffect } from 'react';
import { useHotkeyRecorder, formatKeyCode } from '../hooks/useHotkeyRecorder.js';
import { useT } from '../hooks/useT.js';

const HOTKEY_LABELS = {
  tabPrefix: 'Tab-Wechsel (Präfix)',
  search: 'Suche',
  combat: 'Kampf-Tracker',
  undo: 'Rückgängig',
};

const HOTKEY_DESCRIPTIONS = {
  tabPrefix: 'Verwendet Ctrl+[Zahl] für die Tab-Navigation. Standard: Zifferntasten.',
  search: 'Öffnet die Volltextsuche.',
  combat: 'Öffnet/schließt den Kampf-Tracker.',
  undo: 'Macht die letzte Aktion rückgängig (Shift+Ctrl+Z für Redo).',
};

const HOTKEY_DEFAULTS = {
  tabPrefix: 'Digit',
  search: 'KeyF',
  combat: 'KeyK',
  undo: 'KeyZ',
};

export default function HotkeySettings({ hotkeys, onChange }) {
  const t = useT();
  // Erkennt, ob der User von den Standardwerten abweicht
  const isModified = Object.entries(HOTKEY_DEFAULTS).some(
    ([k, v]) => hotkeys[k] !== v && hotkeys[k] !== undefined,
  );

  return (
    <div className="settings-field">
      <label className="settings-label">
        Tastenkürzel
        {isModified && (
          <button
            type="button"
            className="settings-button settings-button--secondary settings-button--small"
            onClick={() => onChange({ ...HOTKEY_DEFAULTS })}
            title={t('hotkeyReset')}
            style={{ marginLeft: 8, fontSize: 11 }}
          >
            ↺ Auf Standard
          </button>
        )}
      </label>
      <div className="settings-help" style={{ marginBottom: 8 }}>
        Klicke auf ein Feld und drücke die gewünschte Taste. Mit Escape brichst du ab.
      </div>
      {Object.keys(HOTKEY_LABELS).map((key) => (
        <HotkeyRow
          key={key}
          hotkeyKey={key}
          label={HOTKEY_LABELS[key]}
          description={HOTKEY_DESCRIPTIONS[key]}
          value={hotkeys[key] || HOTKEY_DEFAULTS[key]}
          onChange={(newValue) => onChange({ ...hotkeys, [key]: newValue })}
        />
      ))}
    </div>
  );
}

function HotkeyRow({ hotkeyKey, label, description, value, onChange }) {
  const t = useT();
  const recorder = useHotkeyRecorder(value);
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  useEffect(() => {
    if (!recorder.recording && recorder.value && recorder.value !== localValue) {
      onChange(recorder.value);
      setLocalValue(recorder.value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording, recorder.value]);

  const displayValue = hotkeyKey === 'tabPrefix'
    ? `Ctrl+[1-${formatKeyCode(value).replace('Digit', '')}]`
    : `Ctrl+${formatKeyCode(localValue)}`;

  return (
    <div className="settings-hotkey-row">
      <label>
        {label}
        <div className="settings-help" style={{ fontSize: 10 }}>{description}</div>
      </label>
      <button
        type="button"
        className={`settings-input settings-hotkey-input ${recorder.recording ? 'is-recording' : ''}`}
        onClick={() => recorder.recording ? recorder.stop() : recorder.start()}
        title={t('hotkeyRecord')}
      >
        {recorder.recording ? '… Taste drücken' : displayValue}
      </button>
    </div>
  );
}
