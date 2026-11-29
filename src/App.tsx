/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { PauseModal } from './components/PauseModal';
import { TitleOverlay } from './components/TitleOverlay';
import { soundEngine } from './game/audio';
import { GameEngine } from './game/GameEngine';
import { CameraMode, FloatingNameplate, GamePhase, HudSnapshot, PalSpeciesId } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  fps: 60,
  palsCaught: 0,
  spheresRemaining: 14,
  paldiumShards: 0,
  wood: 0,
  stone: 0,
  campfiresBuilt: 0,
  workbenchesBuilt: 0,
  palSummoned: false,
  discoveredSpecies: [],
  speciesCounts: {
    lambpuff: 0,
    sparkit: 0,
    penglet: 0,
    ignisaur: 0,
  },
  party: [null, null, null],
  activePartyIndex: -1,
  companionSpecies: null,
  hintBanner: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const nameplateNodesRef = useRef<(HTMLDivElement | null)[]>([]);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [cameraMode, setCameraMode] = useState<CameraMode>('third');
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const handleNameplatesUpdate = useCallback((plates: FloatingNameplate[]) => {
    const nodes = nameplateNodesRef.current;
    for (let i = 0; i < plates.length; i++) {
      const node = nodes[i];
      if (!node) continue;
      const p = plates[i];
      if (!p.visible) {
        if (node.style.display !== 'none') {
          node.style.display = 'none';
        }
        continue;
      }

      if (node.style.display !== 'block') {
        node.style.display = 'block';
      }
      node.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      node.style.borderColor = p.stunned ? '#FFC83D' : p.weakened ? '#FF7B59' : 'rgba(255, 255, 255, 0.25)';

      const nameEl = node.querySelector('[data-role="name"]') as HTMLElement | null;
      if (nameEl && nameEl.textContent !== p.name) {
        nameEl.textContent = p.name;
      }
      const tagEl = node.querySelector('[data-role="tag"]') as HTMLElement | null;
      if (tagEl) {
        tagEl.style.display = p.stunned ? 'inline-block' : 'none';
      }
      const barEl = node.querySelector('[data-role="bar"]') as HTMLElement | null;
      if (barEl) {
        barEl.style.width = `${Math.round(p.hpRatio * 100)}%`;
        barEl.style.backgroundColor = p.stunned ? '#FFC83D' : p.weakened ? '#FF6B4A' : '#4CD98A';
      }
    }
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(
      mount,
      (snapshot) => {
        setHud(snapshot);
      },
      handleNameplatesUpdate,
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [handleNameplatesUpdate]);

  const startGame = useCallback(() => {
    soundEngine.unlockAndStartWind();
    setPhase('playing');
    engineRef.current?.setPhase('playing');
  }, []);

  const toggleCamera = useCallback(() => {
    if (!engineRef.current) return;
    const nextMode = engineRef.current.toggleCameraMode();
    setCameraMode(nextMode);
  }, []);

  const togglePause = useCallback(() => {
    setPhase((prev) => {
      const next: GamePhase = prev === 'playing' ? 'paused' : prev === 'paused' ? 'playing' : prev;
      engineRef.current?.setPhase(next);
      return next;
    });
  }, []);

  const handleResume = useCallback(() => {
    setPhase('playing');
    engineRef.current?.setPhase('playing');
  }, []);

  const handleReset = useCallback(() => {
    engineRef.current?.resetWorld();
    setPhase('playing');
    engineRef.current?.setPhase('playing');
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          togglePause();
        }
      } else if (e.code === 'KeyV' && phase === 'playing') {
        e.preventDefault();
        toggleCamera();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, toggleCamera, togglePause]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#a8d9ea]">
      {/* Isolated WebGL mount container */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {phase === 'title' && <TitleOverlay onStart={startGame} />}

      {phase === 'playing' && (
        <GameHUD
          hud={hud}
          cameraMode={cameraMode}
          muted={muted}
          onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
          onLookDelta={(dx, dy) => engineRef.current?.addLookDelta(dx, dy)}
          onAttack={() => engineRef.current?.triggerAttack()}
          onThrowSphere={() => engineRef.current?.throwPalSphere()}
          onJump={() => engineRef.current?.triggerJump()}
          onToggleCamera={toggleCamera}
          onToggleMute={handleToggleMute}
          onPause={togglePause}
          onSelectPartySlot={(idx) => engineRef.current?.selectPartySlot(idx)}
          onBuildStructure={(type) => engineRef.current?.buildStructure(type)}
          onToggleSummonPal={() => engineRef.current?.toggleSummonPal()}
          nameplateNodesRef={nameplateNodesRef}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          hud={hud}
          onResume={handleResume}
          onReset={handleReset}
          onSelectCompanion={(species: PalSpeciesId) => engineRef.current?.setCompanion(species)}
        />
      )}
    </div>
  );
}
