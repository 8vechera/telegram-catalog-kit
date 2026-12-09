import { AppHeader as CoreAppHeader } from '@catalog-kit/core/react';
import type { ReactNode } from 'react';
import { BrandLogo } from './BrandLogo';

/**
 * Шапка: шапка ядра (закреплена; в Telegram во весь экран её строка — полоса кнопок Telegram «Закрыть» / «⋯», логотип —
 * между ними, как в макете). По краям — `left` («Назад» в браузере) и `right` (бейдж демо).
 */
export function AppHeader({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return <CoreAppHeader logo={<BrandLogo />} left={left} right={right} />;
}
