import { ITEM_FILTER_META_KEY, leseItemFilter, schreibeItemFilter } from '../../shared/tags.js';
import { useMetaWert } from './useMetaWert.js';

export const useItemFilter = () => useMetaWert(ITEM_FILTER_META_KEY, leseItemFilter, schreibeItemFilter);
