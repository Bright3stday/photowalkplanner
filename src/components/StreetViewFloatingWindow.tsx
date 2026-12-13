import {
  Camera,
  Compass,
  ExternalLink,
  Eye,
  KeyRound,
  Maximize2,
  Minimize2,
  Pin,
  RefreshCw,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadGoogleMapsScript } from '../services/googleMaps.ts';
import {
  buildGoogleMapsPanoUrl,
  buildStreetViewStaticUrl,
  fovDegToStreetViewZoom,
  type StreetViewPoint,
} from '../utils/googleStreetView.ts';
import { azimuthToCardinal } from '../utils/solar.ts';

export interface StreetViewPreviewTarget extends StreetViewPoint {
  label: string;
  subtitle?: string;
  isPinned: boolean;
}

interface StreetViewFloatingWindowProps {
  open: boolean;
  apiKey: string;
  isMobile: boolean;
  rightOpen: boolean;
  target: StreetViewPreviewTarget;
  followCamera: boolean;
  onToggleFollow: () => void;
  onClose: () => void;
  onOpenApiSettings: () => void;
  onSyncPovTo3D?: (headingDeg: number, pitchDeg: number) => void;
}

export function StreetViewFloatingWindow({
  open,
  apiKey,
  isMobile,
  rightOpen,
  target,
  followCamera,
  onToggleFollow,
  onClose,
  onOpenApiSettings,
  onSyncPovTo3D,
}: StreetViewFloatingWindowProps) {
  const [mode, setMode] = useState<'pano' | 'snapshot'>('pano');
  const [expanded, setExpanded] = useState(false);
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(null);

  const [panoStatus, setPanoStatus] = useState<'idle' | 'loading' | 'ready' | 'unavailable' | 'error'>('idle');
  const [panoError, setPanoError] = useState('');
  const [panoMeta, setPanoMeta] = useState<{ date?: string; description?: string }>({});

  const [committedSnapshot, setCommittedSnapshot] = useState<{ url: string; nonce: number } | null>(null);
  const [snapshotOutcome, setSnapshotOutcome] = useState<{
    key: string;
    status: 'ready' | 'error';
  } | null>(null);
  const [snapshotNonce, setSnapshotNonce] = useState(0);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const panoHostRef = useRef<HTMLDivElement | null>(null);
  const panoInstanceRef = useRef<any>(null);
  const svServiceRef = useRef<any>(null);
  const internalSyncRef = useRef(false);

  const latestPropsRef = useRef({ followCamera, onSyncPovTo3D });
  useEffect(() => {
    latestPropsRef.current = { followCamera, onSyncPovTo3D };
  });

  const hasKey = Boolean(apiKey.trim());

  const externalMapsUrl = useMemo(() => buildGoogleMapsPanoUrl(target), [target]);

  // Initialize / tear down interactive StreetViewPanorama when open + hasKey + mode === 'pano'
  useEffect(() => {
    if (!open || !hasKey || mode !== 'pano') {
      return;
    }
    let mounted = true;
    const host = panoHostRef.current;
    if (!host) return;

    setPanoStatus('loading');
    setPanoError('');

    loadGoogleMapsScript(apiKey)
      .then((google) => {
        if (!mounted || !host) return;
        const svService = new google.maps.StreetViewService();
        svServiceRef.current = svService;
        const pano = new google.maps.StreetViewPanorama(host, {
          position: { lat: target.lat, lng: target.lng },
          pov: { heading: target.headingDeg, pitch: target.pitchDeg },
          zoom: fovDegToStreetViewZoom(target.fovDeg),
          addressControl: false,
          fullscreenControl: false,
          motionTracking: false,
          enableCloseButton: false,
          linksControl: true,
          panControl: true,
          zoomControl: true,
        });
        panoInstanceRef.current = pano;

        pano.addListener('pov_changed', () => {
          if (internalSyncRef.current) return;
          if (!latestPropsRef.current.followCamera || !latestPropsRef.current.onSyncPovTo3D) return;
          const pov = pano.getPov();
          if (pov) {
            latestPropsRef.current.onSyncPovTo3D(
              ((pov.heading % 360) + 360) % 360,
              Math.max(-55, Math.min(75, pov.pitch)),
            );
          }
        });

        svService.getPanorama(
          {
            location: { lat: target.lat, lng: target.lng },
            radius: 85,
            source: google.maps.StreetViewSource.OUTDOOR,
          },
          (data: any, svStatus: string) => {
            if (!mounted) return;
            if (svStatus === 'OK' && data?.location?.pano) {
              internalSyncRef.current = true;
              pano.setPano(data.location.pano);
              pano.setPov({ heading: target.headingDeg, pitch: target.pitchDeg });
              pano.setZoom(fovDegToStreetViewZoom(target.fovDeg));
              setTimeout(() => {
                internalSyncRef.current = false;
              }, 80);
              setPanoMeta({
                date: data.imageDate,
                description: data.location.shortDescription || data.location.description,
              });
              setPanoStatus('ready');
            } else {
              setPanoStatus('unavailable');
            }
          },
        );
      })
      .catch((err) => {
        if (!mounted) return;
        setPanoStatus('error');
        setPanoError((err as Error).message || 'Could not initialize Google Street View');
      });

    return () => {
      mounted = false;
      const g = (window as any).google;
      if (panoInstanceRef.current && g?.maps?.event?.clearInstanceListeners) {
        g.maps.event.clearInstanceListeners(panoInstanceRef.current);
      }
      panoInstanceRef.current = null;
      svServiceRef.current = null;
    };
    // Initial coords/heading seeded when pano mounts; subsequent target moves handled by debounced effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasKey, mode, apiKey]);

  // Debounced sync when target coordinates / heading / pitch / FOV update in Interactive 360° mode
  useEffect(() => {
    if (!open || !hasKey || mode !== 'pano') return;
    const pano = panoInstanceRef.current;
    const svService = svServiceRef.current;
    const g = (window as any).google;
    if (!pano || !svService || !g?.maps?.StreetViewSource) return;

    const timer = window.setTimeout(() => {
      svService.getPanorama(
        {
          location: { lat: target.lat, lng: target.lng },
          radius: 85,
          source: g.maps.StreetViewSource.OUTDOOR,
        },
        (data: any, svStatus: string) => {
          if (panoInstanceRef.current !== pano) return;
          if (svStatus === 'OK' && data?.location?.pano) {
            internalSyncRef.current = true;
            if (pano.getPano?.() !== data.location.pano) {
              pano.setPano(data.location.pano);
            }
            pano.setPov({ heading: target.headingDeg, pitch: target.pitchDeg });
            pano.setZoom(fovDegToStreetViewZoom(target.fovDeg));
            setTimeout(() => {
              internalSyncRef.current = false;
            }, 80);
            setPanoMeta({
              date: data.imageDate,
              description: data.location.shortDescription || data.location.description,
            });
            setPanoStatus('ready');
          } else {
            setPanoStatus('unavailable');
          }
        },
      );
    }, 140);

    return () => window.clearTimeout(timer);
  }, [
    open,
    hasKey,
    mode,
    target.lat,
    target.lng,
    target.headingDeg,
    target.pitchDeg,
    target.fovDeg,
  ]);

  const desiredSnapshotUrl = useMemo(() => {
    if (!open || !hasKey || mode !== 'snapshot') return '';
    return buildStreetViewStaticUrl({
      lat: target.lat,
      lng: target.lng,
      headingDeg: target.headingDeg,
      pitchDeg: target.pitchDeg,
      fovDeg: target.fovDeg,
      apiKey,
      width: expanded ? 640 : 520,
      height: expanded ? 420 : 340,
    });
  }, [
    open,
    hasKey,
    mode,
    apiKey,
    expanded,
    target.lat,
    target.lng,
    target.headingDeg,
    target.pitchDeg,
    target.fovDeg,
  ]);

  // Debounced Street View Static API snapshot URL commit
  useEffect(() => {
    if (!desiredSnapshotUrl) return;
    const timer = window.setTimeout(() => {
      setCommittedSnapshot({ url: desiredSnapshotUrl, nonce: snapshotNonce });
    }, 240);

    return () => window.clearTimeout(timer);
  }, [desiredSnapshotUrl, snapshotNonce]);

  const committedSnapshotKey = committedSnapshot
    ? `${committedSnapshot.url}#${committedSnapshot.nonce}`
    : '';
  const snapshotStatus: 'idle' | 'loading' | 'ready' | 'error' = !desiredSnapshotUrl
    ? 'idle'
    : !committedSnapshot ||
        committedSnapshot.url !== desiredSnapshotUrl ||
        committedSnapshot.nonce !== snapshotNonce
      ? 'loading'
      : snapshotOutcome?.key === committedSnapshotKey
        ? snapshotOutcome.status
        : 'loading';

  if (!open) return null;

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

  const headingRounded = Math.round(((target.headingDeg % 360) + 360) % 360);
  const cardinal = azimuthToCardinal(headingRounded);

  return (
    <section
      ref={rootRef}
      id="sv-floating-window"
      className={`sv-float-window hud-panel ${expanded ? 'is-expanded' : ''}`}
      style={inlinePosStyle}
      aria-label="Google Street View Preview Window"
    >
      {/* Draggable Title Bar */}
      <div className="sv-float-header" onPointerDown={handleHeaderPointerDown}>
        <div className="sv-float-title-wrap">
          <Eye size={13} color="#f2a93b" style={{ flexShrink: 0 }} />
          <div className="sv-float-title-text">
            <span className="sv-float-title" title={target.label}>
              {target.label}
            </span>
            {target.subtitle && <span className="sv-float-sub">{target.subtitle}</span>}
          </div>
        </div>

        <div className="sv-float-actions">
          {hasKey && (
            <div className="sv-mode-tabs" role="tablist" aria-label="Street View mode">
              <button
                id="sv-mode-pano-btn"
                type="button"
                role="tab"
                aria-selected={mode === 'pano'}
                className={`sv-mode-tab ${mode === 'pano' ? 'is-selected' : ''}`}
                onClick={() => setMode('pano')}
              >
                360°
              </button>
              <button
                id="sv-mode-snapshot-btn"
                type="button"
                role="tab"
                aria-selected={mode === 'snapshot'}
                className={`sv-mode-tab ${mode === 'snapshot' ? 'is-selected' : ''}`}
                onClick={() => setMode('snapshot')}
              >
                Snapshot
              </button>
            </div>
          )}

          <button
            id="sv-follow-btn"
            type="button"
            className={`sv-mini-btn ${followCamera && !target.isPinned ? 'is-active' : ''}`}
            onClick={onToggleFollow}
            title={
              target.isPinned
                ? 'Currently pinned to this stop · Click to follow 3D camera'
                : followCamera
                  ? 'Following live 3D camera · Click to pause updates'
                  : 'Paused · Click to resume following live 3D camera'
            }
          >
            <Pin size={11} />
            <span>{target.isPinned ? 'Pinned' : followCamera ? 'Live' : 'Paused'}</span>
          </button>

          <button
            id="sv-expand-btn"
            type="button"
            className="sv-icon-btn"
            onClick={() => {
              setDragPos(null);
              setExpanded((v) => !v);
            }}
            title={expanded ? 'Compact size' : 'Expand preview'}
            aria-label={expanded ? 'Compact preview' : 'Expand preview'}
          >
            {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>

          <a
            id="sv-open-external"
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="sv-icon-btn"
            title="Open exact Street View position in Google Maps (no API key required)"
            aria-label="Open in Google Maps"
          >
            <ExternalLink size={12} />
          </a>

          <button
            id="sv-close-btn"
            type="button"
            className="sv-icon-btn"
            onClick={() => {
              setDragPos(null);
              onClose();
            }}
            title="Close Street View preview"
            aria-label="Close Street View preview"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Viewport Area */}
      <div className="sv-float-body">
        {!hasKey ? (
          <div className="sv-empty-card">
            <div className="sv-empty-badge">
              <Compass size={14} color="#f2a93b" />
              <span>Real Street Reference · No Key Needed for Google Maps Link</span>
            </div>
            <p className="sv-empty-desc">
              Launch the exact real-world panorama for <strong>{target.label}</strong> in Google Maps, or add an optional Google API key for live embedded 360° &amp; snapshot previews here.
            </p>
            <div className="sv-empty-meta mono">
              <span>
                {target.lat.toFixed(5)}, {target.lng.toFixed(5)}
              </span>
              <span>
                {headingRounded}° {cardinal} · Pitch {Math.round(target.pitchDeg)}° · FOV {Math.round(target.fovDeg)}°
              </span>
            </div>
            <div className="sv-empty-actions">
              <a
                href={externalMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="primary-action-btn sv-action-link"
              >
                <ExternalLink size={13} />
                <span>Open in Google Maps Street View</span>
              </a>
              <button
                type="button"
                className="secondary-action-btn"
                onClick={onOpenApiSettings}
              >
                <KeyRound size={12} />
                <span>Add API Key for Embedded Preview</span>
              </button>
            </div>
          </div>
        ) : mode === 'pano' ? (
          <div style={{ position: 'relative', width: '100%', height: '100%' }}>
            <div ref={panoHostRef} style={{ width: '100%', height: '100%' }} />
            {panoStatus !== 'ready' && (
              <div className="sv-overlay-msg">
                {panoStatus === 'loading' || panoStatus === 'idle' ? (
                  <span>Loading 360° Street View panorama…</span>
                ) : (
                  <div className="sv-overlay-stack">
                    <span>
                      {panoStatus === 'unavailable'
                        ? 'No outdoor Street View imagery found within 85 m of this exact point.'
                        : panoError || 'Embedded 360° panorama failed to load.'}
                    </span>
                    <div className="sv-empty-actions">
                      <a
                        href={externalMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="primary-action-btn sv-action-link"
                      >
                        <ExternalLink size={12} />
                        <span>Open Google Maps</span>
                      </a>
                      <button
                        type="button"
                        className="secondary-action-btn"
                        onClick={onOpenApiSettings}
                      >
                        <KeyRound size={12} />
                        <span>API Key</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="sv-snapshot-wrap">
            {committedSnapshot && (
              <img
                key={committedSnapshotKey}
                src={committedSnapshot.url}
                alt={`Google Street View snapshot at ${target.label}`}
                className="sv-snapshot-img"
                onLoad={() => setSnapshotOutcome({ key: committedSnapshotKey, status: 'ready' })}
                onError={() => setSnapshotOutcome({ key: committedSnapshotKey, status: 'error' })}
              />
            )}
            {snapshotStatus !== 'ready' && (
              <div className="sv-overlay-msg">
                {snapshotStatus === 'error' ? (
                  <div className="sv-overlay-stack">
                    <span>
                      Static snapshot unavailable (ensure Street View Static API is enabled on your key, or switch to 360° view).
                    </span>
                    <div className="sv-empty-actions">
                      <button
                        type="button"
                        className="secondary-action-btn"
                        onClick={() => setMode('pano')}
                      >
                        <Camera size={12} />
                        <span>Use 360° View</span>
                      </button>
                      <button
                        type="button"
                        className="secondary-action-btn"
                        onClick={() => setSnapshotNonce((n) => n + 1)}
                      >
                        <RefreshCw size={12} />
                        <span>Retry</span>
                      </button>
                      <a
                        href={externalMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="primary-action-btn sv-action-link"
                      >
                        <ExternalLink size={12} />
                        <span>Google Maps</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <span>Fetching Street View snapshot…</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Readout Strip */}
      <div className="sv-float-footer mono">
        <span>
          {target.lat.toFixed(5)}, {target.lng.toFixed(5)} · {headingRounded}° {cardinal} · FOV{' '}
          {Math.round(target.fovDeg)}°
        </span>
        {panoMeta.date && <span>Capture {panoMeta.date}</span>}
      </div>
    </section>
  );
}
