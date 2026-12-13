import { Eye, EyeOff, KeyRound, Layers, X } from 'lucide-react';
import { useState } from 'react';
import type { DataSourceMode } from '../types/photowalk.ts';

interface GoogleApiModalProps {
  open: boolean;
  dataSource: DataSourceMode;
  apiKey: string;
  onClose: () => void;
  onSaveKey: (key: string) => void;
  onSelectDataSource: (mode: DataSourceMode) => void;
}

export function GoogleApiModal({
  open,
  dataSource,
  apiKey,
  onClose,
  onSaveKey,
  onSelectDataSource,
}: GoogleApiModalProps) {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [showKey, setShowKey] = useState(false);

  if (!open) return null;

  const hasSavedKey = Boolean(draftKey.trim());

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="3D Engine & Hybrid Google Maps Layer">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} color="#f2a93b" />
            <h2 className="modal-title">3D Environment &amp; Street Layers</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className={`source-option-card ${dataSource === 'osm3d' ? 'is-selected' : ''}`}
            onClick={() => {
              onSelectDataSource('osm3d');
              onClose();
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 12.5 }}>
              <span>OpenStreetMap 3D + Real-Time Shadows</span>
              <span style={{ color: '#3eb489', fontSize: 11 }}>Free · Default</span>
            </div>
            <div style={{ fontSize: 11.5, color: '#9ca0a8' }}>
              Extruded OSM buildings, parks, water, footpaths, and live directional sun shadows anywhere on Earth with zero API keys.
            </div>
          </button>

          <button
            type="button"
            disabled={!hasSavedKey}
            className={`source-option-card ${dataSource === 'google3d' ? 'is-selected' : ''}`}
            onClick={() => {
              onSaveKey(draftKey);
              onSelectDataSource('google3d');
              onClose();
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 12.5 }}>
              <span>Google Photorealistic 3D Tiles</span>
              <span style={{ color: '#f2a93b', fontSize: 11 }}>
                {hasSavedKey ? 'Ready' : 'Needs API Key'}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: '#9ca0a8' }}>
              Photorealistic textured 3D city mesh via Map Tiles API with real-time sun shadow overlay.
            </div>
          </button>

          <button
            type="button"
            disabled={!hasSavedKey}
            className={`source-option-card ${dataSource === 'streetview' ? 'is-selected' : ''}`}
            onClick={() => {
              onSaveKey(draftKey);
              onSelectDataSource('streetview');
              onClose();
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, fontSize: 12.5 }}>
              <span>Google Street View + Sun Path HUD</span>
              <span style={{ color: '#f2a93b', fontSize: 11 }}>
                {hasSavedKey ? 'Ready' : 'Needs API Key'}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: '#9ca0a8' }}>
              360° Street View panoramas overlaid with synchronized PhotoPills solar paths, sunrise/sunset pins, and viewfinder framing.
            </div>
          </button>
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.09)', paddingTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <KeyRound size={13} color="#f2a93b" />
            <span className="section-label">Optional Google Maps Platform API Key</span>
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 11.5, color: '#9ca0a8' }}>
            Stored only in your browser&apos;s localStorage. Enable <strong>Maps JavaScript API</strong>{' '}
            (for embedded 360° Street View &amp; floating previews) and optionally{' '}
            <strong>Street View Static API</strong> (for snapshot images). <strong>Map Tiles API</strong>{' '}
            is only needed for Google 3D Tiles.
          </p>

          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <input
                type={showKey ? 'text' : 'password'}
                className="compact-input mono"
                style={{ width: '100%', paddingRight: 30, height: 32 }}
                placeholder="AIzaSy..."
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
              />
              <button
                type="button"
                className="icon-btn"
                style={{ position: 'absolute', right: 3, top: 3 }}
                onClick={() => setShowKey((s) => !s)}
                aria-label="Toggle API key visibility"
              >
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </div>
            <button
              type="button"
              className="primary-action-btn"
              style={{ flex: '0 0 auto', padding: '0 14px' }}
              onClick={() => {
                onSaveKey(draftKey);
                onClose();
              }}
            >
              Save Key
            </button>
            {apiKey && (
              <button
                type="button"
                className="secondary-action-btn"
                style={{ flex: '0 0 auto', padding: '0 10px' }}
                onClick={() => {
                  setDraftKey('');
                  onSaveKey('');
                  onSelectDataSource('osm3d');
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
