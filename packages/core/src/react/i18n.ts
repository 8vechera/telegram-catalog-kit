import { useTranslation } from 'react-i18next';

/**
 * Переводчик для компонентов ядра. Ядро берёт строки из словаря приложения по ключам `core.*`
 * (список — в packages/core/README.md). Ключи здесь строковые: типизированные ключи приложения
 * (module augmentation i18next) на ядро не распространяются, поэтому — одно приведение типа.
 */
export type CoreT = (key: string, vars?: Record<string, unknown>) => string;

export function useCoreT(): CoreT {
  const { t } = useTranslation();
  return t as unknown as CoreT;
}
