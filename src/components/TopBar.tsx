import {
  Camera,
  ChevronDown,
  Compass,
  Eye,
  Glasses,
  Layers,
  Map as MapIcon,
  MapPin,
  Mountain,
  PanelLeft,
  PanelRight,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { searchLocations } from '../services/geocoding.ts';
import type {
  DataSourceMode,
  GeocodingResult,
  JooChiatLandmark,
  PhotowalkDistrictId,
  PhotowalkPreset,
  ViewMode,
} from '../types/photowalk.ts';

interface TopBarProps {
  walkName: string;
  cityName: string;
  activeDistrict: PhotowalkDistrictId | 'custom';
  viewMode: ViewMode;
  dataSource: DataSourceMode;
  hasGoogleKey: boolean;
  presets: PhotowalkPreset[];
  landmarks: JooChiatLandmark[];
  districtLandmarks: JooChiatLandmark[];
  activePresetId: string;
  leftOpen: boolean;
  rightOpen: boolean;
  streetViewOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleStreetView: () => void;
  onSelectDistrict: (district: PhotowalkDistrictId) => void;
  onSelectViewMode: (mode: ViewMode) => void;
  onSelectPreset: (preset: PhotowalkPreset) => void;
  onSelectLandmark: (landmark: JooChiatLandmark) => void;
  onSelectLocation: (result: GeocodingResult) => void;
  onOpenLayerModal: () => void;
}

const VIEW_MODES: Array<{ id: ViewMode; label: string; shortLabel: string; icon: typeof Eye }> = [
  { id: 'street', label: '3D Street', shortLabel: 'Street', icon: Camera },
  { id: 'aerial', label: '3D Aerial', shortLabel: 'Aerial', icon: Mountain },
  { id: 'split', label: 'Split Map', shortLabel: 'Split', icon: MapIcon },
  { id: 'ar', label: 'AR Sun', shortLabel: 'AR', icon: Compass },
  { id: 'vr', label: 'VR 360°', shortLabel: 'VR', icon: Glasses },
];

export function TopBar({
  cityName,
  activeDistrict,
  viewMode,
  dataSource,
  hasGoogleKey,
  presets,
  landmarks,
  districtLandmarks,
  activePresetId,
  leftOpen,
  rightOpen,
  streetViewOpen,
  onToggleLeft,
  onToggleRight,
  onToggleStreetView,
  onSelectDistrict,
  onSelectViewMode,
  onSelectPreset,
  onSelectLandmark,
  onSelectLocation,
  onOpenLayerModal,
}: TopBarProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const presetsWrapRef = useRef<HTMLDivElement | null>(null);

  const matchingLandmarks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return landmarks.filter(
      (lm) =>
        lm.name.toLowerCase().includes(q) ||
        lm.street.toLowerCase().includes(q) ||
        lm.note.toLowerCase().includes(q),
    );
  }, [query, landmarks]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchLocations(trimmed, controller.signal);
        setResults(res);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setResults([]);
        }
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const onDocPointerDown = (e: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setResults([]);
      }
      if (presetsWrapRef.current && !presetsWrapRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    const onDocKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPresetsOpen(false);
        setResults([]);
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointerDown);
      document.removeEventListener('keydown', onDocKeyDown);
    };
  }, []);

  const dataSourceBadge =
    dataSource === 'google3d' && hasGoogleKey
      ? 'Google 3D'
      : dataSource === 'streetview' && hasGoogleKey
        ? 'Street View'
        : 'OSM 3D';

  const showSearchDropdown =
    matchingLandmarks.length > 0 || results.length > 0 || searching;

  return (
    <header className="topbar hud-panel">
      <div className="topbar-brand">
        <button
          type="button"
          className={`icon-btn ${leftOpen ? 'is-active' : ''}`}
          onClick={onToggleLeft}
          title={leftOpen ? 'Hide Route Planner' : 'Show Route Planner'}
          aria-label="Toggle Route Planner"
        >
          <PanelLeft size={16} />
        </button>

        <svg
          className="topbar-logo-svg"
          width="24"
          height="24"
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
        >
          <rect width="32" height="32" rx="7" fill="#1b1f26" />
          <circle cx="16" cy="16" r="10" stroke="#F2A93B" strokeWidth="1.8" />
          <path
            d="M16 6.5L19.2 12.2M25.5 16L19.8 19.2M16 25.5L12.8 19.8M6.5 16L12.2 12.8"
            stroke="#F2F0EB"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="3" fill="#F2A93B" />
        </svg>

        <h1 className="topbar-title">PhotoWalk</h1>

        <div className="district-switcher" role="group" aria-label="Select photowalk area">
          <button
            id="district-btn-joo-chiat"
            type="button"
            className={`district-switcher-btn ${activeDistrict === 'joo-chiat' ? 'is-selected' : ''}`}
            onClick={() => onSelectDistrict('joo-chiat')}
          >
            Joo Chiat
          </button>
          <button
            id="district-btn-chinatown"
            type="button"
            className={`district-switcher-btn ${activeDistrict === 'chinatown' ? 'is-selected' : ''}`}
            onClick={() => onSelectDistrict('chinatown')}
          >
            Chinatown
          </button>
        </div>

        {activeDistrict === 'custom' && <span className="topbar-city-tag">{cityName}</span>}
      </div>

      {/* Location & Joo Chiat Landmark Search */}
      <div
        ref={searchWrapRef}
        className={`topbar-search-wrap ${mobileSearchOpen ? 'is-mobile-open' : ''}`}
      >
        <div className="search-input-box">
          <Search size={14} className="search-input-icon" />
          <input
            id="location-search-input"
            type="text"
            className="search-input"
            placeholder="Search Joo Chiat, Chinatown, or anywhere…"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim().length < 2) {
                setResults([]);
                setSearching(false);
              }
            }}
            aria-label="Search location"
          />
          {(query || searching || mobileSearchOpen) && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => {
                if (!query && mobileSearchOpen) {
                  setMobileSearchOpen(false);
                } else {
                  setQuery('');
                  setResults([]);
                  setSearching(false);
                }
              }}
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {showSearchDropdown && (
          <div className="dropdown-menu">
            {matchingLandmarks.length > 0 && (
              <>
                <div className="section-label" style={{ padding: '4px 9px 2px' }}>
                  Singapore Heritage Photo Hotspots
                </div>
                {matchingLandmarks.map((lm) => (
                  <button
                    key={lm.id}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      onSelectLandmark(lm);
                      setQuery('');
                      setResults([]);
                      setMobileSearchOpen(false);
                    }}
                  >
                    <span className="dropdown-item-title" style={{ color: '#f2a93b' }}>
                      {lm.name}
                    </span>
                    <span className="dropdown-item-sub">
                      {lm.street} · {lm.bestWindow}
                    </span>
                  </button>
                ))}
              </>
            )}

            {searching && results.length === 0 && (
              <div className="dropdown-item" style={{ color: '#9ca0a8' }}>
                Searching OpenStreetMap…
              </div>
            )}

            {results.length > 0 && (
              <>
                <div className="section-label" style={{ padding: '6px 9px 2px' }}>
                  OpenStreetMap Results
                </div>
                {results.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      onSelectLocation(r);
                      setQuery('');
                      setResults([]);
                      setMobileSearchOpen(false);
                    }}
                  >
                    <span className="dropdown-item-title">{r.shortName}</span>
                    <span className="dropdown-item-sub">{r.displayName}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        )}
      </div>

      {/* View Mode Segmented Switch */}
      <nav className="segmented-control" aria-label="View mode">
        {VIEW_MODES.map((m) => {
          const Icon = m.icon;
          return (
            <button
              key={m.id}
              id={`view-mode-${m.id}`}
              type="button"
              className={`segmented-item ${viewMode === m.id ? 'is-selected' : ''}`}
              onClick={() => onSelectViewMode(m.id)}
            >
              <Icon size={13} />
              <span className="mode-label-full">{m.label}</span>
              <span className="mode-label-short">{m.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Right Controls: Search (mobile) + Singapore Walks + Hotspots + Hybrid Source + Right Drawer Toggle */}
      <div className="topbar-actions">
        <button
          id="mobile-search-toggle-btn"
          type="button"
          className={`icon-btn mobile-search-trigger ${mobileSearchOpen ? 'is-active' : ''}`}
          onClick={() => setMobileSearchOpen((v) => !v)}
          aria-label="Toggle location search"
          title="Search Joo Chiat, Chinatown, or anywhere"
        >
          <Search size={15} />
        </button>

        <div ref={presetsWrapRef} style={{ position: 'relative' }}>
          <button
            id="curated-walks-btn"
            type="button"
            className="pill-btn"
            onClick={() => setPresetsOpen((v) => !v)}
          >
            <span>Walks</span>
            <ChevronDown size={13} />
          </button>

          {presetsOpen && (
            <div className="presets-popover">
              {(activeDistrict === 'chinatown'
                ? ([
                    {
                      id: 'chinatown',
                      heading: 'Chinatown PhotoWalks',
                      items: presets.filter((p) => p.district === 'chinatown'),
                    },
                    {
                      id: 'joo-chiat',
                      heading: 'Joo Chiat & Katong PhotoWalks',
                      items: presets.filter((p) => p.district === 'joo-chiat'),
                    },
                  ] as const)
                : ([
                    {
                      id: 'joo-chiat',
                      heading: 'Joo Chiat & Katong PhotoWalks',
                      items: presets.filter((p) => p.district === 'joo-chiat'),
                    },
                    {
                      id: 'chinatown',
                      heading: 'Chinatown PhotoWalks',
                      items: presets.filter((p) => p.district === 'chinatown'),
                    },
                  ] as const)
              ).map((group, gIdx) => (
                <div
                  key={group.id}
                  style={
                    gIdx > 0
                      ? {
                          marginTop: 4,
                          paddingTop: 4,
                          borderTop: '1px solid rgba(255,255,255,0.08)',
                        }
                      : undefined
                  }
                >
                  <div className="section-label" style={{ padding: '4px 8px 4px' }}>
                    {group.heading}
                  </div>
                  {group.items.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`dropdown-item ${p.id === activePresetId ? 'is-active' : ''}`}
                      onClick={() => {
                        onSelectPreset(p);
                        setPresetsOpen(false);
                      }}
                    >
                      <span className="dropdown-item-title">{p.name}</span>
                      <span className="dropdown-item-sub">
                        {p.stops.length} stops · {p.description}
                      </span>
                    </button>
                  ))}
                </div>
              ))}

              <div
                className="section-label"
                style={{
                  padding: '8px 8px 4px',
                  marginTop: 4,
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                Quick-Jump {activeDistrict === 'chinatown' ? 'Chinatown' : 'Joo Chiat'} Hotspots
              </div>
              {districtLandmarks.map((lm) => (
                <button
                  key={lm.id}
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    onSelectLandmark(lm);
                    setPresetsOpen(false);
                  }}
                >
                  <span
                    className="dropdown-item-title"
                    style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                  >
                    <MapPin size={11} color="#f2a93b" />
                    <span>{lm.name}</span>
                  </span>
                  <span className="dropdown-item-sub">
                    {lm.street} · {lm.bestWindow} · {lm.focalLengthMm}mm
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          id="streetview-pip-btn"
          type="button"
          className={`pill-btn ${streetViewOpen ? 'is-active' : ''}`}
          onClick={onToggleStreetView}
          title={streetViewOpen ? 'Hide Floating Street View' : 'Show Floating Google Street View'}
          aria-label="Toggle Floating Google Street View"
        >
          <Eye size={13} />
          <span className="sv-badge-label">Street View</span>
        </button>

        <button
          id="layer-source-btn"
          type="button"
          className={`pill-btn ${dataSource !== 'osm3d' && hasGoogleKey ? 'is-active' : ''}`}
          onClick={onOpenLayerModal}
          title="3D City Source & Google Maps Hybrid Layer"
        >
          <Layers size={13} />
          <span className="layer-badge-label">{dataSourceBadge}</span>
        </button>

        <button
          type="button"
          className={`icon-btn ${rightOpen ? 'is-active' : ''}`}
          onClick={onToggleRight}
          title={rightOpen ? 'Hide Light & Optics Panel' : 'Show Light & Optics Panel'}
          aria-label="Toggle Light and Optics Panel"
        >
          <PanelRight size={16} />
        </button>
      </div>
    </header>
  );
}
