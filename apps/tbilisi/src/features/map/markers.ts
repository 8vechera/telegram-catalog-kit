/**
 * HTML-метки карты: на каждую группу (одна квартира или кластер) — Marker MapLibre с пустым <div>, внутрь которого
 * React рисует настоящую кнопку (createPortal в CatalogMap): кнопки доступны с клавиатуры, у них aria-label, их
 * видит Playwright. Группы пересчитываются после каждого сдвига / зума (moveend) и смены данных; метка с тем же
 * составом переиспользуется. Только видимая часть карты (+ полэкрана запаса) — DOM не растёт с числом квартир.
 */
import type { Listing } from '../../data/listing';
import { canSplit, clusterByOverlap, groupKey, PIN_BOX, type ScreenPoint } from './cluster';
import { Marker, type MapLibreMap } from './maplibre';

export interface MarkerEntry {
  key: string;
  /** Контейнер метки (его двигает MapLibre) — сюда React рисует кнопку. */
  el: HTMLElement;
  ids: readonly number[];
  /** Кластер, который приближение разделит; false — точки в одном месте или зум предельный: показать список. */
  splittable: boolean;
  /** Квартира выбрана / кластер = выбранный список. */
  selected: boolean;
}

export type MapPoint = Pick<Listing, 'id' | 'lat' | 'lng'>;

export class MarkerLayer {
  private readonly map: MapLibreMap;
  private readonly onChange: (entries: MarkerEntry[]) => void;
  private readonly markers = new Map<string, Marker>();
  private points: readonly MapPoint[] = [];
  private selection: readonly number[] = [];

  constructor(map: MapLibreMap, onChange: (entries: MarkerEntry[]) => void) {
    this.map = map;
    this.onChange = onChange;
  }

  setData(points: readonly MapPoint[], selection: readonly number[]): void {
    this.points = points;
    this.selection = selection;
    this.update();
  }

  /** Экранные координаты точек (для «разделит ли приближение» и подгонки камеры). */
  project(ids: readonly number[]): ScreenPoint[] {
    const wanted = new Set(ids);
    return this.points
      .filter((p) => wanted.has(p.id))
      .map((p) => {
        const s = this.map.project([p.lng, p.lat]);
        return { id: p.id, x: s.x, y: s.y };
      });
  }

  update(): void {
    const map = this.map;
    const box = map.getContainer();
    const w = box.clientWidth;
    const h = box.clientHeight;
    const pad = Math.max(w, h) / 2;
    const byId = new Map<number, MapPoint>();
    const screen: ScreenPoint[] = [];
    for (const p of this.points) {
      const s = map.project([p.lng, p.lat]);
      if (s.x < -pad || s.y < -pad || s.x > w + pad || s.y > h + pad) continue;
      screen.push({ id: p.id, x: s.x, y: s.y });
      byId.set(p.id, p);
    }

    const selected = new Set(this.selection);
    const solo = new Set(this.selection.length === 1 ? this.selection : []);
    const zoom = map.getZoom();
    const maxZoom = map.getMaxZoom();
    const live = new Set<string>();
    const entries: MarkerEntry[] = [];

    for (const group of clusterByOverlap(screen, PIN_BOX, solo)) {
      const ids = group.map((p) => p.id);
      const members = ids.map((id) => byId.get(id)).filter((p): p is MapPoint => p !== undefined);
      if (members.length === 0) continue;
      const lng = members.reduce((s, p) => s + p.lng, 0) / members.length;
      const lat = members.reduce((s, p) => s + p.lat, 0) / members.length;
      const key = groupKey(ids);
      live.add(key);

      let marker = this.markers.get(key);
      if (marker) {
        marker.setLngLat([lng, lat]);
      } else {
        const el = document.createElement('div');
        el.className = 'map-marker';
        marker = new Marker({ element: el, anchor: 'center' }).setLngLat([lng, lat]).addTo(map);
        this.markers.set(key, marker);
      }
      const isSelected =
        ids.length === 1 ? selected.has(ids[0] ?? -1) : ids.length === selected.size && ids.every((id) => selected.has(id));
      const el = marker.getElement();
      el.style.zIndex = isSelected ? '3' : ids.length > 1 ? '2' : '1';
      entries.push({
        key,
        el,
        ids,
        splittable: ids.length > 1 && canSplit(group, zoom, maxZoom),
        selected: isSelected,
      });
    }

    for (const [key, marker] of this.markers) {
      if (!live.has(key)) {
        marker.remove();
        this.markers.delete(key);
      }
    }
    this.onChange(entries);
  }

  destroy(): void {
    for (const marker of this.markers.values()) marker.remove();
    this.markers.clear();
  }
}
