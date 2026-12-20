import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Crosshair,
  Home,
  Map as MapIcon,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { AllyTankStance, HudSnapshot, SquadOrder, StructureSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  onSetOrder: (order: SquadOrder) => void;
  onSetAllyStance: (allyId: string, stance: AllyTankStance) => void;
  onToggleMap: () => void;
  onBarrage: () => void;
  onBarrageP2: () => void;
  onRepair: () => void;
  onRecruit: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onReturnToMenu: () => void;
}

function barColor(ratio: number, team: 'ally' | 'enemy', isCastle: boolean): string {
  if (ratio <= 0) return 'bg-slate-600';
  if (team === 'enemy') {
    return isCastle ? 'bg-red-500' : 'bg-orange-400';
  }
  if (ratio < 0.3) return 'bg-red-500';
  if (ratio < 0.6) return 'bg-amber-400';
  return isCastle ? 'bg-blue-400' : 'bg-sky-400';
}

function StructureRow({ s, isCastle = false }: { s: StructureSnapshot; isCastle?: boolean }) {
  const ratio = s.maxHp > 0 ? Math.max(0, Math.min(1, s.hp / s.maxHp)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] mb-0.5">
        <span className={s.destroyed ? 'text-slate-500 line-through' : 'text-slate-100 font-medium flex items-center gap-1 truncate'}>
          {s.id.includes('castle')
            ? 'Château'
            : s.label.replace('AP Ennemi ', '').replace('Avant-Poste ', '')}
          {s.shielded && !s.destroyed && <Shield className="w-3 h-3 text-amber-300 shrink-0" />}
        </span>
        <span className={`tabular-nums ${s.destroyed ? 'text-red-400 font-semibold' : 'text-slate-300'}`}>
          {s.destroyed ? 'HS' : `${s.hp}`}
        </span>
      </div>
      <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-150 ${barColor(ratio, s.team, isCastle)}`}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}

export function GameHUD({
  hud,
  onSetOrder,
  onSetAllyStance,
  onToggleMap,
  onBarrage,
  onBarrageP2,
  onRepair,
  onRecruit,
  onTogglePause,
  onToggleMute,
  onRestart,
  onReturnToMenu,
}: GameHUDProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockCollapsed((c) => !c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const barrageReady = hud.barrageCooldown <= 0.05 && hud.playerAlive;
  const hasLivingAllyFactory = hud.allyFactoryAliveCount > 0;
  const canRecruit = hud.gold >= hud.recruitCost && hud.hasDeadAlly && hasLivingAllyFactory;

  const orders: Array<{ id: SquadOrder; label: string; key: string }> = [
    { id: 'west', label: 'Déf. O', key: '1' },
    { id: 'east', label: 'Déf. E', key: '2' },
    { id: 'attack_west', label: 'Atq. O', key: '3' },
    { id: 'attack_east', label: 'Atq. E', key: '4' },
    { id: 'castle', label: 'Château', key: '5' },
  ];

  const bannerColors = {
    info: 'border-sky-400/50 text-sky-100',
    warning: 'border-amber-400/60 text-amber-100',
    danger: 'border-red-500/80 text-red-100',
    success: 'border-emerald-400/60 text-emerald-100',
  };

  const isCoop = hud.playerMode === 'coop2p';
  const p2BarrageReady = hud.p2BarrageCooldown <= 0.05 && hud.player2Alive;
  const p2HpRatio = hud.player2MaxHp > 0 ? Math.max(0, Math.min(1, hud.player2Hp / hud.player2MaxHp)) : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-10">
      {/* Split-screen vertical divider & player viewport headers (zero overlap with bottom dock) */}
      {isCoop && !hud.mapOpen && (
        <>
          <div className="pointer-events-none fixed top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-white/40 z-0" />
          <div
            className="pointer-events-none fixed top-4 left-1/2 -translate-x-[calc(100%+12px)] rounded-md border border-amber-400/55 px-2.5 py-1 text-[11px] font-semibold text-amber-200 whitespace-nowrap"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.86)' }}
          >
            J1 · ZQSD · Espace · E
          </div>
          <div
            className="pointer-events-auto fixed top-[68px] right-4 flex items-center gap-3 rounded-lg border border-emerald-400/55 px-3 py-2"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.88)' }}
          >
            <div className="min-w-[130px]">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-200">
                <span>J2 · Commandant II</span>
                <span className="tabular-nums">
                  {hud.player2Alive
                    ? `${hud.player2Hp}`
                    : hud.p2RespawnTimer > 0
                    ? `${Math.ceil(hud.p2RespawnTimer)}s`
                    : 'HS'}
                </span>
              </div>
              <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden mt-1">
                <div
                  className={`h-full transition-all duration-150 ${
                    !hud.player2Alive ? 'bg-slate-600' : p2HpRatio < 0.3 ? 'bg-red-500' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${p2HpRatio * 100}%` }}
                />
              </div>
              <div className="text-[10px] text-slate-300 mt-1">↑↓←→ · Entrée / Fin · L</div>
            </div>
            <button
              type="button"
              disabled={!p2BarrageReady}
              onClick={onBarrageP2}
              title="Déployer un barrage bloquant J2 [L / Ctrl droit]"
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                p2BarrageReady
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span className="tabular-nums">
                {p2BarrageReady ? 'Barrage [L]' : `${Math.ceil(hud.p2BarrageCooldown)}s`}
              </span>
            </button>
          </div>
        </>
      )}

      {/* Top-Left: Symmetrical Base Status + Individual Allied Tank Stances */}
      <div className="pointer-events-auto fixed top-4 left-4 flex flex-col gap-2.5 w-[290px]">
        <div
          className="rounded-lg border border-white/15 px-3.5 py-2.5 w-full"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
        >
          <div className="grid grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-sky-300">Alliés</div>
              <StructureRow s={hud.allyOutposts.west} />
              <StructureRow s={hud.allyOutposts.east} />
              <StructureRow s={hud.allyOutposts.westRear} />
              <StructureRow s={hud.allyOutposts.eastRear} />
              <StructureRow s={hud.allyFactories.west} />
              <StructureRow s={hud.allyFactories.east} />
              <StructureRow s={hud.allyCastle} isCastle />
            </div>
            <div className="space-y-1 border-l border-white/10 pl-3">
              <div className="text-[11px] font-semibold text-red-300">Ennemis</div>
              <StructureRow s={hud.enemyOutposts.west} />
              <StructureRow s={hud.enemyOutposts.east} />
              <StructureRow s={hud.enemyOutposts.westRear} />
              <StructureRow s={hud.enemyOutposts.eastRear} />
              <StructureRow s={hud.enemyFactories.west} />
              <StructureRow s={hud.enemyFactories.east} />
              <StructureRow s={hud.enemyCastle} isCastle />
            </div>
          </div>
          {hud.allyFactoryAliveCount === 0 && (
            <div className="mt-2 px-2 py-1 rounded bg-red-950/90 border border-red-500/60 text-[10px] font-semibold text-red-200 text-center">
              Usines détruites — réapparition bloquée
            </div>
          )}
        </div>

        {/* Individual Allied Tank Stances (Défense / Attaque) */}
        {!hud.mapOpen && hud.allies.length > 0 && (
          <div
            className="rounded-lg border border-white/15 px-3 py-2 w-full flex flex-col gap-1.5"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
          >
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 shrink-0">
            <span>Escadron allié ({hud.allies.length})</span>
            <span className="text-[10px] font-normal text-slate-400">Défense / Attaque</span>
          </div>
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
          {hud.allies.map((a) => {
            const hpPct = a.maxHp > 0 ? Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100)) : 0;
            const shortName = a.name.replace('Char ', '');
            return (
              <div
                key={a.id}
                className={`flex items-center gap-2 ${a.alive ? '' : 'opacity-40'}`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-100 font-medium truncate">{shortName}</span>
                    <span className="text-[10px] tabular-nums text-slate-400">
                      {a.alive ? `${a.hp}` : a.respawnTimer > 0 ? `${Math.ceil(a.respawnTimer)}s` : 'HS'}
                    </span>
                  </div>
                  <div className="h-1 w-full rounded bg-slate-800 overflow-hidden mt-0.5">
                    <div
                      className={`h-full transition-all duration-150 ${
                        a.stance === 'attack' ? 'bg-orange-400' : 'bg-sky-400'
                      }`}
                      style={{ width: `${hpPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={!a.alive}
                    onClick={() => onSetAllyStance(a.id, 'defense')}
                    title={`Défendre nos avant-postes (${a.name})`}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors disabled:cursor-not-allowed ${
                      a.stance === 'defense'
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Shield className="w-2.5 h-2.5" />
                    <span>Déf.</span>
                  </button>
                  <button
                    type="button"
                    disabled={!a.alive}
                    onClick={() => onSetAllyStance(a.id, 'attack')}
                    title={`Attaquer les défenses ennemies (${a.name})`}
                    className={`inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-[10px] font-semibold cursor-pointer transition-colors disabled:cursor-not-allowed ${
                      a.stance === 'attack'
                        ? 'bg-orange-500 text-slate-950'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <Crosshair className="w-2.5 h-2.5" />
                    <span>Atq.</span>
                  </button>
                </div>
              </div>
            );
          })}
          </div>
          </div>
        )}
      </div>

      {/* Top-Right: Telemetry & Quick Controls */}
      <div
        className="pointer-events-auto fixed top-4 right-4 flex items-center gap-3 rounded-lg border border-white/15 px-3.5 py-2.5"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
      >
        <div className="flex items-center gap-2 text-xs text-slate-200 whitespace-nowrap tabular-nums">
          <span className="font-semibold text-amber-200">Vague {hud.wave}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-amber-300 font-semibold">{hud.gold} or</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span>{hud.score} pts</span>
        </div>

        <div className="flex items-center gap-1 border-l border-white/15 pl-2.5">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Activer le son' : 'Couper le son'}
            className="p-1.5 rounded hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={hud.mode === 'paused' ? 'Reprendre' : 'Pause'}
            className="p-1.5 rounded hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
          >
            {hud.mode === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onRestart}
            aria-label="Recommencer la partie"
            className="p-1.5 rounded hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            aria-label="Retour au menu (1J / 2J)"
            title="Retour au menu (1J / 2J)"
            className="p-1.5 rounded hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Event Banner */}
      {hud.banner && !hud.mapOpen && (
        <div
          key={hud.banner.id}
          className={`banner-enter fixed top-20 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-lg border text-center max-w-md ${bannerColors[hud.banner.tone]}`}
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
        >
          <div className="font-display text-sm sm:text-base font-bold tracking-wide">
            {hud.banner.title}
          </div>
          {hud.banner.subtitle && (
            <div className="text-xs text-slate-200 mt-0.5">{hud.banner.subtitle}</div>
          )}
        </div>
      )}

      {/* Respawn Notices (centered in each player's split viewport in 2P mode) */}
      {!hud.playerAlive && hud.mode === 'playing' && !hud.mapOpen && (
        <div
          className={`fixed top-1/2 ${
            isCoop ? 'left-1/4' : 'left-1/2'
          } -translate-x-1/2 -translate-y-1/2 px-5 py-3 rounded-lg border text-center ${
            hasLivingAllyFactory ? 'border-amber-400/50' : 'border-red-500/80'
          }`}
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
        >
          <div className={`text-sm font-semibold ${hasLivingAllyFactory ? 'text-amber-200' : 'text-red-300'}`}>
            {isCoop ? 'Char J1 détruit' : 'Char Commandant détruit'}
          </div>
          <div className="text-xs text-slate-300 mt-1 tabular-nums">
            {hasLivingAllyFactory
              ? `Redéploiement depuis une usine dans ${Math.ceil(hud.respawnTimer)} s`
              : 'Les 2 usines sont détruites — réapparition impossible'}
          </div>
        </div>
      )}

      {isCoop && !hud.player2Alive && hud.mode === 'playing' && !hud.mapOpen && (
        <div
          className={`fixed top-1/2 left-3/4 -translate-x-1/2 -translate-y-1/2 px-5 py-3 rounded-lg border text-center ${
            hasLivingAllyFactory ? 'border-emerald-400/50' : 'border-red-500/80'
          }`}
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.92)' }}
        >
          <div className={`text-sm font-semibold ${hasLivingAllyFactory ? 'text-emerald-200' : 'text-red-300'}`}>
            Char J2 détruit
          </div>
          <div className="text-xs text-slate-300 mt-1 tabular-nums">
            {hasLivingAllyFactory
              ? `Redéploiement depuis une usine dans ${Math.ceil(hud.p2RespawnTimer)} s`
              : 'Les 2 usines sont détruites — réapparition impossible'}
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.mode === 'paused' && !hud.mapOpen && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-slate-950/55">
          <div
            className="flex flex-col items-center gap-4 px-8 py-6 rounded-xl border border-white/15 min-w-[260px]"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
          >
            <h2 className="font-display text-2xl font-bold text-amber-100">Pause</h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onTogglePause}
                className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer whitespace-nowrap"
              >
                Reprendre
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="px-5 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-100 font-medium text-sm cursor-pointer whitespace-nowrap"
              >
                Rejouer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      {!hud.mapOpen && (
        <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[96vw]">
          <button
            type="button"
            onClick={() => setDockCollapsed((c) => !c)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-t-md border border-b-0 border-white/15 text-[11px] font-medium text-slate-200 hover:text-white cursor-pointer transition-colors"
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.84)' }}
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Afficher ordres' : 'Masquer ordres'}</span>
          </button>

          {!dockCollapsed && (
            <div
              className="flex flex-wrap lg:flex-nowrap items-center justify-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-white/15"
              style={{ backgroundColor: 'rgba(15, 23, 42, 0.88)' }}
            >
              {/* Commander hull & reload */}
              <div className="flex flex-col w-24 shrink-0 pr-2 border-r border-white/15">
                <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                  <span className="font-medium text-amber-200">Char</span>
                  <span className="tabular-nums">{hud.playerAlive ? `${hud.playerHp}` : 'HS'}</span>
                </div>
                <div className="h-1.5 w-full rounded bg-slate-800 overflow-hidden mb-1">
                  <div
                    className="h-full bg-amber-400 transition-all duration-100"
                    style={{
                      width: `${Math.max(0, Math.min(100, (hud.playerHp / hud.playerMaxHp) * 100))}%`,
                    }}
                  />
                </div>
                <div className="h-1 w-full rounded bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-300 transition-all duration-75"
                    style={{ width: `${hud.reloadRatio * 100}%` }}
                  />
                </div>
              </div>

              {/* Squad Tactical Orders */}
              <div className="flex items-center gap-1 pr-2 border-r border-white/15">
                {orders.map((o) => {
                  const active = hud.order === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => onSetOrder(o.id)}
                      className={`px-2 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {o.label} <span className="opacity-65 text-[10px]">{o.key}</span>
                    </button>
                  );
                })}
              </div>

              {/* Action Buttons: Tactical Map [F], Barrage [E], Repair [R], Reinforce [C] */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMap}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-400 hover:bg-sky-300 text-slate-950 whitespace-nowrap transition-colors cursor-pointer"
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Carte [F]</span>
                </button>

                <button
                  type="button"
                  disabled={!barrageReady}
                  onClick={onBarrage}
                  title="Déployer un barrage bloquant + frappe d'artillerie [E]"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    barrageReady
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {barrageReady ? 'Barrage [E]' : `${Math.ceil(hud.barrageCooldown)}s`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!hud.canRepair}
                  onClick={onRepair}
                  title={hud.repairTargetLabel ? `Réparer ${hud.repairTargetLabel}` : 'Tout est intact'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-600/90 hover:bg-emerald-500 text-white whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span className="tabular-nums">{hud.repairCost}</span>
                </button>

                <button
                  type="button"
                  disabled={!canRecruit}
                  onClick={onRecruit}
                  title={
                    !hasLivingAllyFactory
                      ? 'Usines détruites — réapparition impossible'
                      : hud.hasDeadAlly
                      ? 'Réapparaître un char allié depuis une usine [C]'
                      : 'Aucun char allié à réapparaître (soin par les chars réparateurs uniquement)'
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-sky-700 hover:bg-sky-600 text-white whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="tabular-nums">{hud.recruitCost}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
