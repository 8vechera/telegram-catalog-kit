/**
 * Подложка карты — OpenFreeMap (векторные тайлы OpenMapTiles по данным OpenStreetMap; бесплатно, без ключа).
 * Светлая тема — стиль Positron, тёмная — Dark. Поверх стиля (transformStyle, до показа):
 *  - подписи — на языке интерфейса: name:ru / name:en / name:ka, запасной — латиница (для ru/en) и `name`;
 *    у грузинского — без заглавных (text-transform: none): заглавные мтаврули шрифты подложки не знают;
 *  - палитра ближе к макету A2 / B2: тёплая земля, зелёные парки, голубая вода (слои по id; нет слоя — пропуск).
 * Только типы MapLibre: модуль чистый, его проверяют тесты без браузера.
 */
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { Lang } from '../../data/constants';

export type MapScheme = 'light' | 'dark';

export const MAP_STYLE_URL: Readonly<Record<MapScheme, string>> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

/**
 * Подпись источников — как в TileJSON OpenFreeMap (одинаковые строки MapLibre показывает один раз). Задана явно, чтобы
 * не пропала, даже если стиль загрузился частично. Требование лицензий OSM / OpenMapTiles — подпись видна всегда.
 */
export const MAP_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';

/** Единственный акцент приложения (styles/app.css: --brand) — круги «примерного» адреса. */
export const ACCENT = '#A25A3B';
/** Заливка круга (макет: --approxFill .13 светлая / .18 тёмная); выбранная квартира — плотнее. */
export const APPROX_FILL: Readonly<Record<MapScheme, number>> = { light: 0.13, dark: 0.18 };

/** Поле подписи по языку: латиница лучше грузинских букв для читателя ru/en; грузинский — сразу `name`. */
const NAME_FIELDS: Readonly<Record<Lang, readonly string[]>> = {
  ru: ['name:ru', 'name:latin', 'name'],
  en: ['name:en', 'name_en', 'name:latin', 'name'],
  ka: ['name:ka', 'name'],
};

export function labelField(lang: Lang): ExpressionSpecification {
  return ['coalesce', ...NAME_FIELDS[lang].map((f): ExpressionSpecification => ['get', f])] as ExpressionSpecification;
}

/** Подпись из названия (а не номер дороги `ref`): в выражении есть поле name… */
function isNameLabel(field: unknown): boolean {
  return JSON.stringify(field ?? null).includes('"name');
}

type PaintPatch = Readonly<Record<string, string>>;

/** Цвета макета (_import/mockups/build.py: TH.a.map / TH.b.map) по id слоёв Positron / Dark. */
const PALETTE: Readonly<Record<MapScheme, Readonly<Record<string, PaintPatch>>>> = {
  light: {
    background: { 'background-color': '#F1EBE2' },
    landuse_residential: { 'fill-color': '#EEE7DD' },
    park: { 'fill-color': '#DCE6CB' },
    landcover_wood: { 'fill-color': '#D3DFC1' },
    water: { 'fill-color': '#B7D1E6' },
    waterway: { 'line-color': '#9EC0DA' },
    building: { 'fill-color': '#E8DFD3' },
    road_area_pier: { 'fill-color': '#F1EBE2' },
    road_pier: { 'line-color': '#F1EBE2' },
    highway_path: { 'line-color': '#F7F2EB' },
    highway_minor: { 'line-color': '#FBF8F3' },
    highway_major_casing: { 'line-color': '#E2D6C7' },
    highway_motorway_casing: { 'line-color': '#E2D6C7' },
    label_other: { 'text-color': '#7A6A5F' },
    water_name_point_label: { 'text-color': '#3F6F94' },
    water_name_line_label: { 'text-color': '#3F6F94' },
  },
  dark: {
    background: { 'background-color': '#131518' },
    landuse_residential: { 'fill-color': '#16181B' },
    landuse_park: { 'fill-color': '#15201A' },
    landcover_wood: { 'fill-color': '#15201A' },
    water: { 'fill-color': '#1A3044' },
    waterway: { 'line-color': '#24425E' },
    building: { 'fill-color': '#101214' },
    road_area_pier: { 'fill-color': '#131518' },
    road_pier: { 'line-color': '#131518' },
    highway_path: { 'line-color': '#1D2024' },
    highway_minor: { 'line-color': '#1D2024' },
    highway_major_inner: { 'line-color': '#2B2F36' },
    highway_major_casing: { 'line-color': '#0C0D0F' },
    highway_motorway_inner: { 'line-color': '#2B2F36' },
    highway_motorway_casing: { 'line-color': '#0C0D0F' },
    water_name: { 'text-color': '#6F93B4' },
    highway_name_other: { 'text-color': '#7B8189' },
    place_other: { 'text-color': '#8E959D' },
    place_suburb: { 'text-color': '#8E959D' },
    place_village: { 'text-color': '#8E959D' },
    place_town: { 'text-color': '#8E959D' },
    place_city: { 'text-color': '#8E959D' },
    place_city_large: { 'text-color': '#8E959D' },
  },
};

/** Стиль OpenFreeMap → наш: язык подписей и палитра. Исходный объект не меняется. */
export function tuneStyle(style: StyleSpecification, scheme: MapScheme, lang: Lang): StyleSpecification {
  const palette = PALETTE[scheme];
  const text = labelField(lang);
  const layers = style.layers.map((layer): LayerSpecification => {
    const patch = palette[layer.id];
    let next: LayerSpecification = patch
      ? { ...layer, paint: { ...(layer as { paint?: object }).paint, ...patch } }
      : layer;
    if (next.type === 'symbol' && isNameLabel(next.layout?.['text-field'])) {
      next = { ...next, layout: { ...next.layout, 'text-field': text } };
      // заглавные у грузинского — буквы мтаврули, их в шрифтах OpenFreeMap нет: подписи районов пропадали целиком
      if (lang === 'ka' && next.layout?.['text-transform'] !== undefined) {
        next = { ...next, layout: { ...next.layout, 'text-transform': 'none' } };
      }
    }
    return next;
  });
  return { ...style, layers };
}
