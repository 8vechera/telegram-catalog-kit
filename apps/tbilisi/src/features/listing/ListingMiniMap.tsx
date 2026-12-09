import { useNearViewport } from '@catalog-kit/core/react';
import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScheme } from '../../app/use-scheme';
import { ChunkBoundary } from '../../components/ChunkBoundary';
import type { Listing } from '../../data/listing';
import { useLang } from '../../i18n/use-lang';

const MiniMap = lazy(() => import('../map/MiniMap'));

/**
 * Место под мини-карту (макет A4): полоса 100 px со скруглением и рамкой. Чанк с MapLibre — только когда блок
 * подошёл к экрану; карта не загрузилась (нет WebGL, нет сети) — блок пропадает, адрес над ним остаётся.
 */
export function ListingMiniMap({ listing, address }: { listing: Listing; address: string }) {
  const { t } = useTranslation();
  const { lang } = useLang();
  const scheme = useScheme();
  const ref = useRef<HTMLDivElement>(null);
  const near = useNearViewport(ref, true, '300px 0px');
  const [failed, setFailed] = useState(false);
  const fail = () => {
    setFailed(true);
  };

  if (failed) return null;
  return (
    <div
      ref={ref}
      className="catalog-map relative mt-2.5 h-[100px] overflow-hidden rounded-2xl border border-line dark:rounded-xl"
    >
      {near && (
        <ChunkBoundary fallback={null} onError={fail}>
          <Suspense fallback={null}>
            <MiniMap
              listing={listing}
              scheme={scheme}
              lang={lang}
              label={t('detail.mapLabel', { address })}
              attributionLabel={t('map.attribution')}
              onError={fail}
            />
          </Suspense>
        </ChunkBoundary>
      )}
    </div>
  );
}
