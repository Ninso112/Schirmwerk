import { SICHERHEIT_META_KEY, leseSicherheit, schreibeSicherheit } from '../../shared/sicherheit.js';
import { useMetaWert } from './useMetaWert.js';

export const useSicherheit = () => useMetaWert(SICHERHEIT_META_KEY, leseSicherheit, schreibeSicherheit);
