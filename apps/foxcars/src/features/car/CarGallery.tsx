import { Gallery, type GalleryImage } from '@catalog-kit/core/react';
import { ImageOff, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRepo } from '../../app/repo-context';
import type { Car, CarVideo } from '../../data/schema';

interface CarGalleryProps {
  car: Car;
  heading: string;
  onLightboxChange?: (open: boolean) => void;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60))}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Галерея лота: карусель кадров 1080 (ядро: свайп, счётчик, лайтбокс) + «Видео лота».
 * Видео не грузится, пока не нажали кнопку (preload="none", постер — обложка).
 */
export function CarGallery({ car, heading, onLightboxChange }: CarGalleryProps) {
  const { t } = useTranslation();
  const repo = useRepo();
  const [videoOpen, setVideoOpen] = useState(false);

  const images: GalleryImage[] = car.media.photos.map((p, i) => ({
    src: repo.photoUrl(p.src, 1080),
    thumbSrc: repo.photoUrl(p.src, 400),
    alt: t('card.photoAlt', { title: heading, n: i + 1 }),
    width: p.w,
    height: p.h,
  }));
  const video = car.media.video;
  const videoUrl = video ? repo.videoUrl(video.file) : null;

  const videoButton =
    video && videoUrl && !videoOpen ? (
      <button
        type="button"
        onClick={() => {
          setVideoOpen(true);
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/65 pr-3 pl-2.5 text-[13px] font-semibold text-white backdrop-blur-sm hover:bg-black/80"
      >
        <Play size={15} fill="currentColor" aria-hidden="true" />
        {t('car.video')}
        <span className="font-normal text-white/75 tabular-nums">{formatDuration(video.duration_s)}</span>
      </button>
    ) : null;

  return (
    <div>
      <Gallery
        images={images}
        label={t('car.galleryLabel', { title: heading })}
        overlay={videoButton}
        onLightboxChange={onLightboxChange}
        empty={
          <>
            <div className="flex size-full flex-col items-center justify-center gap-2 text-hint">
              <ImageOff size={36} aria-hidden="true" />
              <span className="text-sm">{t('card.noPhoto')}</span>
            </div>
            {videoButton && <div className="absolute bottom-3 left-3">{videoButton}</div>}
          </>
        }
      />
      {videoOpen && video && videoUrl && (
        <LotVideo
          video={video}
          url={videoUrl}
          poster={images[0]?.src}
          label={t('car.videoLabel', { title: heading })}
          closeLabel={t('car.closeVideo')}
          onClose={() => {
            setVideoOpen(false);
          }}
        />
      )}
    </div>
  );
}

interface LotVideoProps {
  video: CarVideo;
  url: string;
  poster: string | undefined;
  label: string;
  closeLabel: string;
  onClose: () => void;
}

function LotVideo({ video, url, poster, label, closeLabel, onClose }: LotVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // кнопку только что нажали — пробуем сразу запустить; запрет автоплея → останутся controls
    el.play().catch(() => undefined);
  }, []);
  return (
    <div className="relative mt-2 overflow-hidden bg-black lg:rounded-[var(--radius-card)]">
      <video
        ref={ref}
        src={url}
        poster={poster}
        controls
        playsInline
        preload="none"
        width={video.w}
        height={video.h}
        aria-label={label}
        className="mx-auto block max-h-[75dvh] w-auto max-w-full"
        data-testid="lot-video"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute top-2 right-2 inline-flex size-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
      >
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
