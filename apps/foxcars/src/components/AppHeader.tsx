import { AppHeader as CoreAppHeader } from '@catalog-kit/core/react';
import type { ReactNode } from 'react';
import { BrandLink } from './BrandLink';

/** Высота шапки (h-14) + нижняя граница — для отступа липких блоков под ней (десктоп: колонка фильтров). */
export { HEADER_OFFSET } from '@catalog-kit/core/react';

/**
 * Шапка FoxCars: шапка ядра (закреплена, под строкой состояния и кнопками Telegram во весь экран) с логотипом
 * по центру (решено на ревью 02.12; поиск — в каталоге, над фильтрами). По краям — `left` («Назад» в браузере)
 * и `right` (бейдж демо).
 */
export function AppHeader({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return <CoreAppHeader logo={<BrandLink />} left={left} right={right} />;
}
