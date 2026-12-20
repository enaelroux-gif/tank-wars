/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { EndOverlay } from './components/EndOverlay';
import { GameHUD } from './components/GameHUD';
import { TacticalMapModal } from './components/TacticalMapModal';
import { TitleOverlay } from './components/TitleOverlay';
import { BastionEngine } from './game/engine';
import { AllyTankStance, HudSnapshot, InfantryGroup, PlayerMode, SquadOrder, WORLD_CONFIG, loadBestScore } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  mode: 'menu',
  playerMode: 'solo',
  phase: 'outposts',
  enemyPhase: 'outposts',
  order: 'west',
  mapOpen: false,
  wave: 1,
  maxWaves: WORLD_CONFIG.maxWaves,
  waveCountdown: 0,
  enemiesRemaining: 0,
  enemiesKilled: 0,
  gold: 100,
  score: 0,
  bestScore: loadBestScore(),
  playerX: 0,
  playerZ: 240,
  playerHp: 380,
  playerMaxHp: 380,
  playerAlive: true,
  respawnTimer: 0,
  player2X: 10,
  player2Z: 240,
  player2Hp: 440,
  player2MaxHp: 440,
  player2Alive: false,
  p2RespawnTimer: 0,
  p2BarrageCooldown: 0,
  reloadRatio: 1,
  barrageCooldown: 0,
  barrageMaxCooldown: WORLD_CONFIG.barrageCooldown,
  repairCost: WORLD_CONFIG.repairCost,
  recruitCost: WORLD_CONFIG.recruitCost,
  canRepair: false,
  repairTargetLabel: null,
  hasDeadAlly: false,
  allyFactoryAliveCount: 2,
  enemyFactoryAliveCount: 2,
  allyOutposts: {
    west: {
      id: 'ally_west',
      team: 'ally',
      label: 'Avant-Poste Ouest Av.',
      x: WORLD_CONFIG.allyWestOutpostPos.x,
      z: WORLD_CONFIG.allyWestOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    east: {
      id: 'ally_east',
      team: 'ally',
      label: 'Avant-Poste Est Av.',
      x: WORLD_CONFIG.allyEastOutpostPos.x,
      z: WORLD_CONFIG.allyEastOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    westRear: {
      id: 'ally_west_rear',
      team: 'ally',
      label: 'Avant-Poste Diag. O.',
      x: WORLD_CONFIG.allyWestRearOutpostPos.x,
      z: WORLD_CONFIG.allyWestRearOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    eastRear: {
      id: 'ally_east_rear',
      team: 'ally',
      label: 'Avant-Poste Diag. E.',
      x: WORLD_CONFIG.allyEastRearOutpostPos.x,
      z: WORLD_CONFIG.allyEastRearOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
  },
  allyFactories: {
    west: {
      id: 'ally_factory_west',
      team: 'ally',
      label: 'Usine Ouest',
      x: WORLD_CONFIG.allyFactoryWestPos.x,
      z: WORLD_CONFIG.allyFactoryWestPos.z,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
    },
    east: {
      id: 'ally_factory_east',
      team: 'ally',
      label: 'Usine Est',
      x: WORLD_CONFIG.allyFactoryEastPos.x,
      z: WORLD_CONFIG.allyFactoryEastPos.z,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
    },
  },
  allyCastle: {
    id: 'ally_castle',
    team: 'ally',
    label: 'Château Allié',
    x: WORLD_CONFIG.allyCastlePos.x,
    z: WORLD_CONFIG.allyCastleGateZ,
    hp: WORLD_CONFIG.castleMaxHp,
    maxHp: WORLD_CONFIG.castleMaxHp,
    destroyed: false,
    shielded: true,
  },
  enemyOutposts: {
    west: {
      id: 'enemy_west',
      team: 'enemy',
      label: 'AP Ennemi Ouest Av.',
      x: WORLD_CONFIG.enemyWestOutpostPos.x,
      z: WORLD_CONFIG.enemyWestOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    east: {
      id: 'enemy_east',
      team: 'enemy',
      label: 'AP Ennemi Est Av.',
      x: WORLD_CONFIG.enemyEastOutpostPos.x,
      z: WORLD_CONFIG.enemyEastOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    westRear: {
      id: 'enemy_west_rear',
      team: 'enemy',
      label: 'AP Ennemi Diag. O.',
      x: WORLD_CONFIG.enemyWestRearOutpostPos.x,
      z: WORLD_CONFIG.enemyWestRearOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
    eastRear: {
      id: 'enemy_east_rear',
      team: 'enemy',
      label: 'AP Ennemi Diag. E.',
      x: WORLD_CONFIG.enemyEastRearOutpostPos.x,
      z: WORLD_CONFIG.enemyEastRearOutpostPos.z,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
    },
  },
  enemyFactories: {
    west: {
      id: 'enemy_factory_west',
      team: 'enemy',
      label: 'Usine Enn. O.',
      x: WORLD_CONFIG.enemyFactoryWestPos.x,
      z: WORLD_CONFIG.enemyFactoryWestPos.z,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
    },
    east: {
      id: 'enemy_factory_east',
      team: 'enemy',
      label: 'Usine Enn. E.',
      x: WORLD_CONFIG.enemyFactoryEastPos.x,
      z: WORLD_CONFIG.enemyFactoryEastPos.z,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
    },
  },
  enemyCastle: {
    id: 'enemy_castle',
    team: 'enemy',
    label: 'Château Ennemi',
    x: WORLD_CONFIG.enemyCastlePos.x,
    z: WORLD_CONFIG.enemyCastleGateZ,
    hp: WORLD_CONFIG.castleMaxHp,
    maxHp: WORLD_CONFIG.castleMaxHp,
    destroyed: false,
    shielded: true,
  },
  allies: [],
  infantryUnits: [],
  enemyUnits: [],
  barrages: [],
  banner: null,
  muted: false,
  contextLost: false,
  webglUnavailable: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BastionEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const engine = new BastionEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = (mode?: PlayerMode) => engineRef.current?.startGame(mode);
  const handleReturnToMenu = () => engineRef.current?.returnToMenu();
  const handleSetOrder = (order: SquadOrder) => engineRef.current?.setOrder(order);
  const handleToggleMap = () => engineRef.current?.toggleMap();
  const handleCloseMap = () => engineRef.current?.closeMap();
  const handlePlaceAlly = (id: string, x: number, z: number) => engineRef.current?.placeAllyTank(id, x, z);
  const handlePlaceInfantry = (id: number, x: number, z: number) => engineRef.current?.placeInfantryUnit(id, x, z);
  const handlePlaceInfantryGroup = (group: InfantryGroup, x: number, z: number, count?: number) =>
    engineRef.current?.placeInfantryGroup(group, x, z, count);
  const handlePlaceZone = (tankIds: string[], soldierIds: number[], x: number, z: number) =>
    engineRef.current?.placeZoneUnits(tankIds, soldierIds, x, z);
  const handleSetAllyStance = (id: string, stance: AllyTankStance) => engineRef.current?.setAllyStance(id, stance);
  const handleBarrage = () => engineRef.current?.triggerBarrage();
  const handleBarrageP2 = () => engineRef.current?.triggerBarrageP2();
  const handleRepair = () => engineRef.current?.triggerRepair();
  const handleRecruit = () => engineRef.current?.triggerRecruit();
  const handleTogglePause = () => engineRef.current?.togglePause();
  const handleToggleMute = () => engineRef.current?.toggleMute();

  return (
    <main className="relative w-full h-screen overflow-hidden bg-slate-950">
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {hud.webglUnavailable && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950 p-6 text-center">
          <div className="max-w-md rounded-xl border border-white/15 bg-slate-900 p-6">
            <h1 className="font-display text-2xl font-bold text-amber-100">WebGL indisponible</h1>
            <p className="mt-2 text-sm text-slate-300">
              Votre navigateur ne permet pas d&apos;afficher la scène 3D. Activez l&apos;accélération
              matérielle puis rechargez la page.
            </p>
          </div>
        </div>
      )}

      {hud.contextLost && !hud.webglUnavailable && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/15 bg-slate-900 p-5 text-sm text-slate-200">
            Rendu 3D interrompu. Restauration en cours…
          </div>
        </div>
      )}

      {!hud.webglUnavailable && hud.mode === 'menu' && (
        <TitleOverlay
          bestScore={hud.bestScore}
          onStartSolo={() => handleStart('solo')}
          onStartCoop={() => handleStart('coop2p')}
        />
      )}

      {!hud.webglUnavailable && (hud.mode === 'playing' || hud.mode === 'paused') && (
        <GameHUD
          hud={hud}
          onSetOrder={handleSetOrder}
          onSetAllyStance={handleSetAllyStance}
          onToggleMap={handleToggleMap}
          onBarrage={handleBarrage}
          onBarrageP2={handleBarrageP2}
          onRepair={handleRepair}
          onRecruit={handleRecruit}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onRestart={() => handleStart()}
          onReturnToMenu={handleReturnToMenu}
        />
      )}

      {!hud.webglUnavailable && hud.mapOpen && (hud.mode === 'playing' || hud.mode === 'paused') && (
        <TacticalMapModal
          hud={hud}
          onPlaceAlly={handlePlaceAlly}
          onPlaceInfantry={handlePlaceInfantry}
          onPlaceInfantryGroup={handlePlaceInfantryGroup}
          onPlaceZone={handlePlaceZone}
          onSetAllyStance={handleSetAllyStance}
          onSetOrder={handleSetOrder}
          onClose={handleCloseMap}
        />
      )}

      {!hud.webglUnavailable && (hud.mode === 'victory' || hud.mode === 'defeat') && (
        <EndOverlay hud={hud} onRestart={() => handleStart()} onReturnToMenu={handleReturnToMenu} />
      )}
    </main>
  );
}
