// React-слой ядра: компоненты каталога без предметной специфики.
// Строки берутся из словаря приложения по ключам core.* (см. packages/core/README.md).
export { ActiveChips, type ActiveChipsProps } from './ActiveChips';
export { AppHeader, HEADER_OFFSET, type AppHeaderProps } from './AppHeader';
export { CheckList, type CheckListProps } from './CheckList';
export { FilterPanel, type FilterPanelProps } from './FilterPanel';
export { BottomSheet, FilterSheet, type BottomSheetProps, type FilterSheetProps } from './FilterSheet';
export { Gallery, Lightbox, type GalleryImage, type GalleryProps, type LightboxProps } from './Gallery';
export { EmptyState, ErrorState, ProductGrid, type ProductGridProps } from './ProductGrid';
export { RangeInput, type RangeInputProps } from './RangeInput';
export { SearchInput, type SearchInputProps } from './SearchInput';
export { SortSelect, type SortOption, type SortSelectProps } from './SortSelect';
export { ToggleRow, type ToggleRowProps } from './ToggleRow';
export { convertAlt, formatRangeNumber, useNumberFormat } from './format';
export {
  useDebouncedCallback,
  useDisableVerticalSwipes,
  useInTelegram,
  useMediaQuery,
  useNearViewport,
  useTelegramBackButton,
  useTelegramMainButton,
  type TelegramMainButtonOptions,
} from './hooks';
export { useCoreT, type CoreT } from './i18n';
export { useAppLanguage, type AppLanguage } from './language';
export { useToast } from './Toast';
export { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, RefreshIcon, SearchIcon, XIcon } from './icons';
