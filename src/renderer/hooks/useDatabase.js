import { useState, useEffect, useCallback } from 'react';

function invoke(channel, ...args) {
  return window?.electron?.ipc?.invoke(channel, ...args);
}

// Hook für Charaktere
export function useCharacters() {
  const [characters, setCharacters] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke('characters:getAll');
      setCharacters(result || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = useCallback(async (data) => {
    const id = await invoke('characters:create', data);
    await load();
    return id;
  }, [load]);

  const update = useCallback(async (id, data) => {
    await invoke('characters:update', { id, data });
    await load();
  }, [load]);

  const remove = useCallback(async (id) => {
    await invoke('characters:delete', id);
    await load();
  }, [load]);

  return { characters, loading, error, reload: load, createCharacter: create, updateCharacter: update, deleteCharacter: remove };
}

// Hook für NPCs
export function useNpcs(filters = {}) {
  const [npcs, setNpcs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Filter als JSON-String cachen, damit useMemo nur bei tatsächlicher
  // Filter-Änderung neu berechnet.
  const filtersKey = JSON.stringify(filters || {});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await invoke('npcs:getAll', JSON.parse(filtersKey));
      setNpcs(result || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filtersKey]);

  useEffect(() => { load(); }, [load]);

  const create = useCallback(async (data) => {
    const id = await invoke('npcs:create', data);
    await load();
    return id;
  }, [load]);

  const update = useCallback(async (id, data) => {
    await invoke('npcs:update', { id, data });
    await load();
  }, [load]);

  const remove = useCallback(async (id) => {
    await invoke('npcs:delete', id);
    await load();
  }, [load]);

  return { npcs, loading, error, reload: load, createNpc: create, updateNpc: update, deleteNpc: remove };
}
