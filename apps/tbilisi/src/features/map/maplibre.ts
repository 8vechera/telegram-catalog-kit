/**
 * MapLibre GL JS v6 — ТОЛЬКО в ленивых чанках карты (CatalogMap, MiniMap импортируют его отсюда; основной чанк — нет).
 * Тут же — стили MapLibre (уходят в CSS ленивого чанка) и адрес воркера: v6 — только ES-модули, воркер сборщик
 * собирает отдельным файлом (Vite: `?worker&url`, по документации MapLibre для Vite 8 / Rolldown).
 */
import 'maplibre-gl/dist/maplibre-gl.css';
import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

setWorkerUrl(workerUrl);

export { MapLibreMap, Marker, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
