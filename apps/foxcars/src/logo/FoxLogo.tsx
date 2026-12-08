import type { SVGProps } from 'react';
import { cars, fox } from './glyphs.json';
import { logoAspect, logoMarkup, logoViewBox, type LogoParts } from './logo';

// только F/X и CARS (подпись заставки в бандл не попадает — именованный импорт JSON)
const parts: LogoParts = { fox, cars };
const VIEW_BOX = logoViewBox(parts);
const ASPECT = logoAspect(parts);
// id градиента — свой: пока заставка на экране, на странице два логотипа
const MARKUP = logoMarkup(parts, { id: 'fch' });

/**
 * Логотип «F⊙X — CARS —» (src/logo/logo.ts). Высоту задаёт класс, ширина — по пропорции.
 * Цвета в светлой и тёмной теме — переменные `--fcl-*` на классе `fc-logo` (styles/app.css).
 */
export function FoxLogo({ className = '', ...rest }: Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'children'>) {
  return (
    <svg
      viewBox={VIEW_BOX}
      style={{ aspectRatio: ASPECT }}
      className={`fc-logo w-auto ${className}`}
      aria-hidden="true"
      focusable="false"
      // разметка — своя, из контуров букв (не пользовательские данные)
      dangerouslySetInnerHTML={{ __html: MARKUP }}
      {...rest}
    />
  );
}
