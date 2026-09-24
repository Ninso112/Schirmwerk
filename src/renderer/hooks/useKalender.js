import { KALENDER_META_KEY, leseKalender, schreibeKalender } from '../../shared/kalender.js';
import { useMetaWert } from './useMetaWert.js';

/** @returns {[ReturnType<typeof leseKalender>|null, (naechster: object) => Promise<void>]} */
export const useKalender = () => useMetaWert(KALENDER_META_KEY, leseKalender, schreibeKalender);
