import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Footprints,
  Map as MapIcon,
  Minus,
  Plus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface MobileWalkControlsProps {
  visible: boolean;
  focalLengthMm: number;
  isSplit: boolean;
  onWalkVectorChange: (forward: number, right: number) => void;
  onStep: (forwardM: number, rightM: number) => void;
  onChangeFocal: (focalMm: number) => void;
  onToggleSplit: () => void;
}

const FOCAL_CYCLE = [24, 35, 50, 85];

export function MobileWalkControls(props: MobileWalkControlsProps) {
  if (!props.visible) return null;
  return <MobileWalkControlsInner {...props} />;
}

function MobileWalkControlsInner({
  focalLengthMm,
  isSplit,
  onWalkVectorChange,
  onStep,
  onChangeFocal,
  onToggleSplit,
}: MobileWalkControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePtrRef = useRef<{ id: number; downAt: number } | null>(null);
  const [puck, setPuck] = useState({ x: 0, y: 0, active: false });

  useEffect(() => {
    return () => {
      onWalkVectorChange(0, 0);
    };
  }, [onWalkVectorChange]);

  const updateVectorFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return { nx: 0, ny: 0 };
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = 32;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const nx = dx / maxR;
    const ny = dy / maxR;
    onWalkVectorChange(-ny, nx);
    setPuck({ x: dx, y: dy, active: true });
    return { nx, ny };
  };

  const resetPad = () => {
    activePtrRef.current = null;
    onWalkVectorChange(0, 0);
    setPuck({ x: 0, y: 0, active: false });
  };

  const handleCycleFocal = () => {
    const idx = FOCAL_CYCLE.findIndex((f) => f > focalLengthMm);
    onChangeFocal(FOCAL_CYCLE[idx >= 0 ? idx : 0]);
  };

  return (
    <>
      {/* Virtual Thumbpad for Walking & Stepping */}
      <div
        ref={padRef}
        id="mobile-walk-pad"
        className={`mobile-walk-pad ${puck.active ? 'is-active' : ''}`}
        role="group"
        aria-label="Virtual walk thumbpad"
        onPointerDown={(e) => {
          e.stopPropagation();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic events without active pointer capture
          }
          activePtrRef.current = { id: e.pointerId, downAt: performance.now() };
          updateVectorFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePtrRef.current?.id !== e.pointerId) return;
          e.stopPropagation();
          updateVectorFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePtrRef.current?.id !== e.pointerId) return;
          e.stopPropagation();
          const elapsed = performance.now() - activePtrRef.current.downAt;
          const { nx, ny } = updateVectorFromClient(e.clientX, e.clientY);
          resetPad();
          if (elapsed < 220 && Math.hypot(nx, ny) >= 0.25) {
            onStep(-ny * 6, nx * 6);
          }
        }}
        onPointerCancel={(e) => {
          e.stopPropagation();
          resetPad();
        }}
      >
        <ChevronUp size={13} className="walk-dir-chevron top" aria-hidden="true" />
        <ChevronDown size={13} className="walk-dir-chevron bottom" aria-hidden="true" />
        <ChevronLeft size={13} className="walk-dir-chevron left" aria-hidden="true" />
        <ChevronRight size={13} className="walk-dir-chevron right" aria-hidden="true" />

        <div
          className="mobile-walk-puck"
          style={{
            transform: `translate3d(calc(-50% + ${puck.x}px), calc(-50% + ${puck.y}px), 0)`,
          }}
        >
          <Footprints size={14} />
          {!puck.active && <span className="walk-puck-label">WALK</span>}
        </div>
      </div>

      {/* Compact Lens Zoom & Quick Split-Map Rail */}
      <div className="mobile-action-rail" role="group" aria-label="Lens and map quick actions">
        <button
          id="mobile-zoom-in-btn"
          type="button"
          className="mobile-rail-btn"
          onClick={(e) => {
            e.stopPropagation();
            onChangeFocal(Math.min(200, focalLengthMm + 10));
          }}
          aria-label="Zoom in focal length"
          title="Zoom in (+10mm)"
        >
          <Plus size={15} />
        </button>

        <button
          id="mobile-focal-cycle-btn"
          type="button"
          className="mobile-rail-btn is-focal mono"
          onClick={(e) => {
            e.stopPropagation();
            handleCycleFocal();
          }}
          aria-label="Cycle focal length presets"
          title="Tap to cycle 24 / 35 / 50 / 85mm"
        >
          {focalLengthMm}
        </button>

        <button
          id="mobile-zoom-out-btn"
          type="button"
          className="mobile-rail-btn"
          onClick={(e) => {
            e.stopPropagation();
            onChangeFocal(Math.max(14, focalLengthMm - 10));
          }}
          aria-label="Zoom out focal length"
          title="Zoom out (-10mm)"
        >
          <Minus size={15} />
        </button>

        <div className="mobile-rail-divider" aria-hidden="true" />

        <button
          id="mobile-map-toggle-btn"
          type="button"
          className={`mobile-rail-btn ${isSplit ? 'is-active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleSplit();
          }}
          aria-label="Toggle Split Map"
          title="Toggle Split Map"
        >
          <MapIcon size={15} />
        </button>
      </div>
    </>
  );
}
