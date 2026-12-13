import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  ExternalLink,
  Maximize2,
  Minimize2,
  Navigation,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FacadePhotoItem, LandmarkPhotoSpot } from '../data/landmarkPhotos.ts';
import { fetchNearbyCommonsPhotos } from '../services/wikimediaPhotos.ts';
import { normalizeHeadingDeg } from '../utils/geo.ts';
import { buildGoogleMapsPanoUrl } from '../utils/googleStreetView.ts';
import { azimuthToCardinal } from '../utils/solar.ts';

export interface FacadePhotoContext {
  id: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  headingDeg: number;
  pitchDeg: number;
  fovDeg: number;
  facadeFacingDeg?: number;
  curatedSpot?: LandmarkPhotoSpot;
  initialPhotos: FacadePhotoItem[];
}

interface FacadePhotoModalProps {
  context: FacadePhotoContext | null;
  isMobile: boolean;
  rightOpen: boolean;
  onClose: () => void;
  onJumpToSpot?: (spot: LandmarkPhotoSpot) => void;
}

export function FacadePhotoModal({
  context,
  isMobile,
  rightOpen,
  onClose,
  onJumpToSpot,
}: FacadePhotoModalProps) {
  const [expanded, setExpanded] = useState(false);
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);
  const [selectedState, setSelectedState] = useState<{ contextId: string; index: number }>({
    contextId: '',
    index: 0,
  });
  const [nearbyState, setNearbyState] = useState<{
    contextId: string;
    done: boolean;
    photos: FacadePhotoItem[];
  }>({
    contextId: '',
    done: false,
    photos: [],
  });
  const [loadedKeys, setLoadedKeys] = useState<Record<string, true>>({});
  const [errorKeys, setErrorKeys] = useState<Record<string, true>>({});

  const rootRef = useRef<HTMLDivElement | null>(null);

  const externalMapsUrl = useMemo(() => {
    if (!context) return 'https://www.google.com/maps';
    return buildGoogleMapsPanoUrl({
      lat: context.lat,
      lng: context.lng,
      headingDeg: context.headingDeg,
      pitchDeg: context.pitchDeg,
      fovDeg: context.fovDeg,
    });
  }, [context]);

  useEffect(() => {
    if (!context) return;
    const controller = new AbortController();
    const excludeUrls = new Set<string>();
    for (const p of context.initialPhotos) {
      excludeUrls.add(p.thumbUrl);
      excludeUrls.add(p.pageUrl);
    }

    fetchNearbyCommonsPhotos(context.lat, context.lng, 160, excludeUrls, controller.signal)
      .then((fetched) => {
        if (!controller.signal.aborted) {
          setNearbyState({ contextId: context.id, done: true, photos: fetched });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setNearbyState({ contextId: context.id, done: true, photos: [] });
        }
      });

    return () => controller.abort();
  }, [context]);

  useEffect(() => {
    if (!context) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [context, onClose]);

  if (!context) return null;

  const isSearchingNearby = nearbyState.contextId !== context.id || !nearbyState.done;
  const nearbyPhotos = nearbyState.contextId === context.id ? nearbyState.photos : [];
  const photos = [...context.initialPhotos, ...nearbyPhotos];

  const rawIndex = selectedState.contextId === context.id ? selectedState.index : 0;
  const activeIndex = photos.length > 0 ? Math.max(0, Math.min(rawIndex, photos.length - 1)) : 0;
  const activePhoto = photos[activeIndex] ?? null;

  const photoKey = activePhoto ? `${context.id}:${activePhoto.id}` : '';
  const isImgLoaded = Boolean(photoKey && loadedKeys[photoKey]);
  const isImgErrored = Boolean(photoKey && errorKeys[photoKey]);

  const handleClose = () => {
    setDragPos(null);
    onClose();
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isMobile) return;
    const tag = (e.target as HTMLElement | null)?.closest('button, a');
    if (tag) return;
    const el = rootRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const originLeft = rect.left;
    const originTop = rect.top;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
      const maxTop = Math.max(66, window.innerHeight - rect.height - 8);
      setDragPos({
        left: Math.max(8, Math.min(maxLeft, originLeft + dx)),
        top: Math.max(66, Math.min(maxTop, originTop + dy)),
      });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activeDragPos = isMobile ? null : dragPos;
  const inlinePosStyle: React.CSSProperties | undefined = isMobile
    ? undefined
    : activeDragPos
      ? { left: activeDragPos.left, top: activeDragPos.top, right: 'auto' }
      : { right: rightOpen ? 312 : 16, top: 70 };

  const headingRounded = Math.round(normalizeHeadingDeg(context.headingDeg));
  const headingCardinal = azimuthToCardinal(headingRounded);
  const facingRounded =
    typeof context.facadeFacingDeg === 'number'
      ? Math.round(normalizeHeadingDeg(context.facadeFacingDeg))
      : null;
  const facingCardinal = facingRounded !== null ? azimuthToCardinal(facingRounded) : null;

  return (
    <>
      {isMobile && (
        <div
          className="facade-photo-backdrop"
          onClick={handleClose}
          aria-hidden="true"
        />
      )}
      <section
        ref={rootRef}
        id="facade-photo-card"
        className={`facade-photo-card hud-panel ${expanded ? 'is-expanded' : ''}`}
        style={inlinePosStyle}
        aria-label="Facade Photo Reference Viewer"
      >
        <div className="facade-photo-header" onPointerDown={handleHeaderPointerDown}>
          <div className="facade-photo-title-wrap">
            <Camera size={14} color="#f2a93b" style={{ flexShrink: 0 }} />
            <div className="facade-photo-title-text">
              <span className="facade-photo-title" title={context.title}>
                {context.title}
              </span>
              <span className="facade-photo-sub">
                {context.subtitle}
                {facingCardinal && facingRounded !== null
                  ? ` · ${facingCardinal}-facing (${facingRounded}°)`
                  : ''}
              </span>
            </div>
          </div>

          <div className="facade-photo-actions">
            {photos.length > 0 && (
              <span className="facade-photo-counter mono">
                {activeIndex + 1}/{photos.length}
              </span>
            )}
            {!isMobile && (
              <button
                id="photo-expand-btn"
                type="button"
                className="sv-icon-btn"
                onClick={() => {
                  setDragPos(null);
                  setExpanded((v) => !v);
                }}
                title={expanded ? 'Compact gallery' : 'Expand gallery'}
                aria-label={expanded ? 'Compact gallery' : 'Expand gallery'}
              >
                {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </button>
            )}
            <button
              id="photo-close-btn"
              type="button"
              className="sv-icon-btn"
              onClick={handleClose}
              title="Close facade photos"
              aria-label="Close facade photos"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {activePhoto ? (
          <>
            <div className="facade-photo-stage">
              <img
                key={photoKey}
                src={activePhoto.thumbUrl}
                alt={activePhoto.title}
                className={`facade-photo-hero ${isImgLoaded ? 'is-loaded' : ''}`}
                referrerPolicy="no-referrer"
                onLoad={() =>
                  setLoadedKeys((prev) => (prev[photoKey] ? prev : { ...prev, [photoKey]: true }))
                }
                onError={() =>
                  setErrorKeys((prev) => (prev[photoKey] ? prev : { ...prev, [photoKey]: true }))
                }
              />

              {!isImgLoaded && !isImgErrored && (
                <div className="facade-photo-overlay">
                  <span>Loading reference photo…</span>
                </div>
              )}

              {isImgErrored && (
                <div className="facade-photo-overlay">
                  <span>Photo preview could not be loaded here. Try opening Commons or Street View below.</span>
                </div>
              )}

              <span className="facade-source-pill">
                {activePhoto.source === 'curated'
                  ? 'Verified Facade'
                  : typeof activePhoto.distanceM === 'number'
                    ? `Nearby · ${activePhoto.distanceM} m`
                    : 'Wikimedia Nearby'}
              </span>

              {photos.length > 1 && (
                <>
                  <button
                    id="photo-prev-btn"
                    type="button"
                    className="facade-nav-btn is-prev"
                    onClick={() =>
                      setSelectedState({
                        contextId: context.id,
                        index: (activeIndex - 1 + photos.length) % photos.length,
                      })
                    }
                    title="Previous angle"
                    aria-label="Previous photo"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    id="photo-next-btn"
                    type="button"
                    className="facade-nav-btn is-next"
                    onClick={() =>
                      setSelectedState({
                        contextId: context.id,
                        index: (activeIndex + 1) % photos.length,
                      })
                    }
                    title="Next angle"
                    aria-label="Next photo"
                  >
                    <ChevronRight size={16} />
                  </button>
                </>
              )}
            </div>

            {photos.length > 1 && (
              <div className="facade-photo-thumbs" role="listbox" aria-label="Angle thumbnails">
                {photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    className={`facade-thumb-btn ${idx === activeIndex ? 'is-active' : ''}`}
                    onClick={() => setSelectedState({ contextId: context.id, index: idx })}
                    title={photo.title}
                  >
                    <img
                      src={photo.thumbUrl}
                      alt={photo.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="facade-photo-meta">
              <p className="facade-photo-caption">{activePhoto.caption}</p>
              <div className="facade-photo-credit">
                <span>
                  {activePhoto.author} · {activePhoto.license}
                  {activePhoto.captureDate ? ` · ${activePhoto.captureDate}` : ''}
                </span>
                <a
                  href={activePhoto.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="facade-credit-link"
                >
                  <span>Wikimedia Commons</span>
                  <ExternalLink size={10} />
                </a>
              </div>
            </div>
          </>
        ) : (
          <div className="facade-photo-empty">
            <div className="facade-empty-title">
              <Compass size={14} color="#f2a93b" />
              <span>
                {isSearchingNearby
                  ? 'Searching Wikimedia Commons nearby…'
                  : 'No public Wikimedia photos geotagged within 160 m'}
              </span>
            </div>
            <p className="facade-empty-sub">
              {isSearchingNearby
                ? 'Querying public photography geotagged around this facade.'
                : 'Quiet side lanes and residential terraces often have no geotagged Wikimedia photos yet. Jump straight into Street View for the live 360° street frontage:'}
            </p>
            {!isSearchingNearby && (
              <a
                href={externalMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-action-btn sv-action-link"
              >
                <ExternalLink size={13} />
                <span>Open Google Street View ↗</span>
              </a>
            )}
          </div>
        )}

        <div className="facade-photo-footer">
          <span className="facade-footer-coords mono">
            {context.lat.toFixed(5)}, {context.lng.toFixed(5)} · {headingRounded}° {headingCardinal}
          </span>
          <div className="facade-footer-btns">
            {context.curatedSpot && onJumpToSpot && (
              <button
                id="photo-jump-btn"
                type="button"
                className="secondary-action-btn facade-mini-action"
                onClick={() => onJumpToSpot(context.curatedSpot!)}
                title="Jump 3D camera to this landmark photo vantage"
              >
                <Navigation size={11} />
                <span>Go to Vantage</span>
              </button>
            )}
            <a
              id="photo-streetview-link"
              href={externalMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="secondary-action-btn facade-mini-action"
              title="Open this point in Google Maps Street View"
            >
              <span>Street View</span>
              <ExternalLink size={10} />
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
