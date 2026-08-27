// Hook fuer Hotkey-Aufnahme: der User drueckt eine Taste, der
// Key-Code wird im Hook-State gespeichert.

import { useState, useEffect, useCallback } from 'react';

/**
 * Liest einen KeyboardEvent.code in einen lesbaren String um
 * (z.B. "KeyF" -> "F", "Digit1" -> "1").
 */
export function formatKeyCode(code) {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  return code;
}

export function useHotkeyRecorder(initial = '') {
  const [value, setValue] = useState(initial);
  const [recording, setRecording] = useState(false);

  const start = useCallback(() => {
    setRecording(true);
  }, []);

  const stop = useCallback(() => {
    setRecording(false);
  }, []);

  const reset = useCallback(() => {
    setValue(initial);
  }, [initial]);

  useEffect(() => {
    if (!recording) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      // Spezielle Tasten: Escape bricht ab
      if (e.code === 'Escape') {
        setRecording(false);
        return;
      }
      // Modifier-only-Tasten ignorieren
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      setValue(e.code);
      setRecording(false);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [recording]);

  return { value, setValue, recording, start, stop, reset, formatted: formatKeyCode(value) };
}
