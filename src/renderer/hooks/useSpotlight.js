import { SPOTLIGHT_META_KEY, leseSpotlight, schreibeSpotlight } from '../../shared/spotlight.js';
import { useMetaWert } from './useMetaWert.js';

export const useSpotlight = () => useMetaWert(SPOTLIGHT_META_KEY, leseSpotlight, schreibeSpotlight);
