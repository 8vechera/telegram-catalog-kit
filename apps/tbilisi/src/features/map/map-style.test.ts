import type { StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { approxFeatures } from './layers';
import { labelField, MAP_ATTRIBUTION, MAP_STYLE_URL, tuneStyle } from './map-style';

/** Кусок стиля OpenFreeMap: фон, вода, подпись улицы (name) и номер дороги (ref). */
function sampleStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#ffffff' } },
      { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': '#0000ff', 'fill-opacity': 0.9 } },
      {
        id: 'highway_name_other',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        layout: { 'text-field': ['coalesce', ['get', 'name:latin'], ['get', 'name']], 'text-size': 11 },
      },
      {
        id: 'label_other',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'place',
        layout: { 'text-field': ['get', 'name:latin'], 'text-transform': 'uppercase' },
      },
      {
        id: 'highway_shield',
        type: 'symbol',
        source: 'openmaptiles',
        'source-layer': 'transportation_name',
        layout: { 'text-field': '{ref}' },
      },
    ],
  };
}

describe('стиль подложки', () => {
  it('OpenFreeMap: светлая — Positron, тёмная — Dark; подпись источников с OSM', () => {
    expect(MAP_STYLE_URL.light).toBe('https://tiles.openfreemap.org/styles/positron');
    expect(MAP_STYLE_URL.dark).toBe('https://tiles.openfreemap.org/styles/dark');
    expect(MAP_ATTRIBUTION).toContain('openstreetmap.org/copyright');
  });

  it('подписи — на языке интерфейса, запасные поля по порядку', () => {
    expect(labelField('ru')).toEqual(['coalesce', ['get', 'name:ru'], ['get', 'name:latin'], ['get', 'name']]);
    expect(labelField('ka')).toEqual(['coalesce', ['get', 'name:ka'], ['get', 'name']]);
    expect(labelField('en')[1]).toEqual(['get', 'name:en']);
  });

  it('язык подписей и палитра макета; номер дороги не трогаем; исходный стиль не меняется', () => {
    const src = sampleStyle();
    const before = JSON.stringify(src);
    const out = tuneStyle(src, 'light', 'ka');
    expect(JSON.stringify(src)).toBe(before);

    const byId = new Map(out.layers.map((l) => [l.id, l]));
    expect(byId.get('background')).toMatchObject({ paint: { 'background-color': '#F1EBE2' } });
    // палитра меняет цвет, остальное в paint остаётся
    expect(byId.get('water')).toMatchObject({ paint: { 'fill-color': '#B7D1E6', 'fill-opacity': 0.9 } });
    expect(byId.get('highway_name_other')).toMatchObject({
      layout: { 'text-field': labelField('ka'), 'text-size': 11 },
    });
    expect(byId.get('highway_shield')).toMatchObject({ layout: { 'text-field': '{ref}' } });

    const dark = new Map(tuneStyle(src, 'dark', 'ru').layers.map((l) => [l.id, l]));
    expect(dark.get('background')).toMatchObject({ paint: { 'background-color': '#131518' } });
  });

  it('грузинский — без заглавных (мтаврули нет в шрифтах подложки), русский — как в стиле', () => {
    const ka = new Map(tuneStyle(sampleStyle(), 'light', 'ka').layers.map((l) => [l.id, l]));
    expect(ka.get('label_other')).toMatchObject({ layout: { 'text-transform': 'none' } });
    expect(ka.get('highway_name_other')).not.toHaveProperty(['layout', 'text-transform']);
    const ru = new Map(tuneStyle(sampleStyle(), 'light', 'ru').layers.map((l) => [l.id, l]));
    expect(ru.get('label_other')).toMatchObject({ layout: { 'text-transform': 'uppercase' } });
  });

  it('круги — только у «примерных» квартир с радиусом; выбранная помечена', () => {
    const fc = approxFeatures(
      [
        { id: 1, lat: 41.72, lng: 44.74, location_precision: 'approximate', location_radius_m: 150 },
        { id: 2, lat: 41.73, lng: 44.77, location_precision: 'exact', location_radius_m: null },
        { id: 3, lat: 41.76, lng: 44.79, location_precision: 'approximate', location_radius_m: 600 },
      ],
      new Set([3]),
    );
    expect(fc.features.map((f) => f.properties)).toEqual([
      { id: 1, sel: false },
      { id: 3, sel: true },
    ]);
    expect(fc.features[0]?.geometry.coordinates[0]).toHaveLength(49);
  });
});
