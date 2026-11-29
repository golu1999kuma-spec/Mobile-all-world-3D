import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
}

const MAX_RADIUS = 40;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ onChange }) => {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const originRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerId.current = e.pointerId;

    const ringRect = ringRef.current?.getBoundingClientRect();
    if (ringRect) {
      const baseCenterX = ringRect.left + ringRect.width * 0.5;
      const baseCenterY = ringRect.top + ringRect.height * 0.5;
      const distFromAnchor = Math.hypot(e.clientX - baseCenterX, e.clientY - baseCenterY);
      if (distFromAnchor <= 64) {
        originRef.current = { x: baseCenterX, y: baseCenterY };
        updateFromPointer(e.clientX, e.clientY);
        return;
      }
    }

    originRef.current = { x: e.clientX, y: e.clientY };
    setKnob({ x: 0, y: 0, active: true });
    onChange(0, 0);
  };

  const updateFromPointer = (clientX: number, clientY: number) => {
    const dx = clientX - originRef.current.x;
    const dy = clientY - originRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    setKnob({ x: kx, y: ky, active: true });
    onChange(kx / MAX_RADIUS, ky / MAX_RADIUS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    activePointerId.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onChange(0, 0);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className="pointer-events-auto absolute bottom-0 left-0 h-[52vh] w-[28vw] max-w-[200px] touch-none"
      aria-label="Movement joystick"
    >
      {/* Fixed ergonomic anchor ring in bottom-left */}
      <div
        ref={ringRef}
        className="pointer-events-none absolute bottom-3 left-3 flex h-24 w-24 items-center justify-center rounded-full border-2 transition-colors duration-150 sm:bottom-5 sm:left-5 sm:h-28 sm:w-28"
        style={{
          backgroundColor: knob.active ? 'rgba(18, 32, 46, 0.42)' : 'rgba(18, 32, 46, 0.28)',
          borderColor: knob.active ? 'rgba(130, 232, 255, 0.72)' : 'rgba(255, 255, 255, 0.34)',
        }}
      >
        <div
          className="h-10 w-10 rounded-full border-2 shadow-md transition-transform duration-75 sm:h-12 sm:w-12"
          style={{
            backgroundColor: knob.active ? 'rgba(82, 247, 255, 0.88)' : 'rgba(244, 249, 255, 0.85)',
            borderColor: 'rgba(21, 36, 52, 0.55)',
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        />
      </div>
    </div>
  );
};
