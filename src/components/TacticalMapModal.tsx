import React, { useEffect, useRef, useState } from 'react';
import { BoxSelect, Crosshair, Shield, X } from 'lucide-react';
import {
  AllyTankStance,
  HudSnapshot,
  InfantryGroup,
  InfantrySkill,
  SquadOrder,
  WORLD_CONFIG,
} from '../game/types';

interface TacticalMapModalProps {
  hud: HudSnapshot;
  onPlaceAlly: (allyId: string, worldX: number, worldZ: number) => void;
  onPlaceInfantry: (unitId: number, worldX: number, worldZ: number) => void;
  onPlaceInfantryGroup: (group: InfantryGroup, worldX: number, worldZ: number, count?: number) => void;
  onPlaceZone: (tankIds: string[], soldierIds: number[], worldX: number, worldZ: number) => void;
  onSetAllyStance: (allyId: string, stance: AllyTankStance) => void;
  onSetOrder: (order: SquadOrder) => void;
  onClose: () => void;
}

type Selection =
  | { kind: 'tank'; id: string }
  | { kind: 'infantry'; id: number }
  | { kind: 'group'; group: InfantryGroup }
  | { kind: 'groupRandom'; group: InfantryGroup; count: number }
  | null;

// Map world coordinates to SVG percentage coordinates (0..100)
const MIN_X = -WORLD_CONFIG.playableHalfX;
const MAX_X = WORLD_CONFIG.playableHalfX;
const MIN_Z = WORLD_CONFIG.playableMinZ;
const MAX_Z = WORLD_CONFIG.playableMaxZ;

function toSvgX(wx: number): number {
  return ((wx - MIN_X) / (MAX_X - MIN_X)) * 100;
}
function toSvgY(wz: number): number {
  return ((wz - MIN_Z) / (MAX_Z - MIN_Z)) * 100;
}
function toWorldCoords(
  clientX: number,
  clientY: number,
  rect: DOMRect
): { x: number; z: number } {
  const rx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const ry = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  return {
    x: MIN_X + rx * (MAX_X - MIN_X),
    z: MIN_Z + ry * (MAX_Z - MIN_Z),
  };
}

const SKILL_META: Record<
  InfantrySkill,
  { code: string; label: string; badgeClass: string; mapClass: string; stroke: string; pinBorder: string }
> = {
  antitank: {
    code: 'AT',
    label: 'Antichar',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-400/50',
    mapClass: 'bg-orange-500 border-orange-100 text-slate-950',
    stroke: 'rgba(249, 115, 22, 0.85)',
    pinBorder: 'border-orange-300 bg-orange-500/35',
  },
  sniper: {
    code: 'SN',
    label: 'Sniper',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-400/50',
    mapClass: 'bg-purple-500 border-purple-100 text-slate-950',
    stroke: 'rgba(168, 85, 247, 0.85)',
    pinBorder: 'border-purple-300 bg-purple-500/35',
  },
  medic: {
    code: 'MD',
    label: 'Médic',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    mapClass: 'bg-emerald-500 border-emerald-100 text-slate-950',
    stroke: 'rgba(16, 185, 129, 0.85)',
    pinBorder: 'border-emerald-300 bg-emerald-500/35',
  },
  assault: {
    code: 'AS',
    label: 'Assaut',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
    mapClass: 'bg-sky-400 border-sky-100 text-slate-950',
    stroke: 'rgba(14, 165, 233, 0.85)',
    pinBorder: 'border-sky-300 bg-sky-500/35',
  },
};

const GROUP_META: Record<
  InfantryGroup,
  { label: string; activeClass: string; badgeClass: string }
> = {
  alpha: {
    label: 'Alpha',
    activeClass: 'bg-amber-500 text-slate-950',
    badgeClass: 'border-amber-400/50 text-amber-200',
  },
  bravo: {
    label: 'Bravo',
    activeClass: 'bg-sky-500 text-slate-950',
    badgeClass: 'border-sky-400/50 text-sky-200',
  },
  charlie: {
    label: 'Charlie',
    activeClass: 'bg-emerald-500 text-slate-950',
    badgeClass: 'border-emerald-400/50 text-emerald-200',
  },
};

export function TacticalMapModal({
  hud,
  onPlaceAlly,
  onPlaceInfantry,
  onPlaceInfantryGroup,
  onPlaceZone,
  onSetAllyStance,
  onSetOrder,
  onClose,
}: TacticalMapModalProps) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const firstAliveTank =
    hud.allies.find((a) => a.alive)?.id ?? (hud.playerAlive ? 'player' : '');
  const [activeTab, setActiveTab] = useState<'tanks' | 'soldiers'>('tanks');
  const [activeGroup, setActiveGroup] = useState<InfantryGroup>('alpha');
  const [randomCount, setRandomCount] = useState<number>(5);
  const [selection, setSelection] = useState<Selection>(
    firstAliveTank ? { kind: 'tank', id: firstAliveTank } : null
  );
  const [dragging, setDragging] = useState<Selection>(null);

  // [V] Zone box-select state: 'off' | 'draw' (drag rectangle) | 'target' (click destination)
  const [zoneMode, setZoneMode] = useState<'off' | 'draw' | 'target'>('off');
  const [zoneStart, setZoneStart] = useState<{ x: number; z: number } | null>(null);
  const [zoneEnd, setZoneEnd] = useState<{ x: number; z: number } | null>(null);
  const [zoneTankIds, setZoneTankIds] = useState<string[]>([]);
  const [zoneSoldierIds, setZoneSoldierIds] = useState<number[]>([]);
  const [zoneEmptyHint, setZoneEmptyHint] = useState(false);

  const zoneStartRef = useRef<{ x: number; z: number } | null>(null);
  const zoneEndRef = useRef<{ x: number; z: number } | null>(null);
  const zoneDrawingRef = useRef(false);
  const latestHudRef = useRef(hud);
  latestHudRef.current = hud;

  const allySoldiers = hud.infantryUnits.filter((sq) => sq.team === 'ally');
  const visibleGroupSoldiers = allySoldiers.filter((sq) => sq.group === activeGroup);
  const enemySoldiers = hud.infantryUnits.filter((sq) => sq.team === 'enemy');

  const resetZone = () => {
    zoneDrawingRef.current = false;
    zoneStartRef.current = null;
    zoneEndRef.current = null;
    setZoneMode('off');
    setZoneStart(null);
    setZoneEnd(null);
    setZoneTankIds([]);
    setZoneSoldierIds([]);
    setZoneEmptyHint(false);
  };

  const computeUnitsInBox = (
    p1: { x: number; z: number },
    p2: { x: number; z: number }
  ): { tankIds: string[]; soldierIds: number[] } => {
    const snap = latestHudRef.current;
    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(p1.x, p2.x);
    const minZ = Math.min(p1.z, p2.z);
    const maxZ = Math.max(p1.z, p2.z);
    const tankIds = snap.allies
      .filter((a) => a.alive && a.x >= minX && a.x <= maxX && a.z >= minZ && a.z <= maxZ)
      .map((a) => a.id);
    const soldierIds = snap.infantryUnits
      .filter(
        (s) =>
          s.team === 'ally' &&
          s.alive &&
          s.x >= minX &&
          s.x <= maxX &&
          s.z >= minZ &&
          s.z <= maxZ
      )
      .map((s) => s.id);
    return { tankIds, soldierIds };
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'KeyV' || e.key.toLowerCase() === 'v') {
        e.preventDefault();
        if (e.repeat) return; // Never flicker draw/off while holding V!
        zoneDrawingRef.current = false;
        zoneStartRef.current = null;
        zoneEndRef.current = null;
        setZoneStart(null);
        setZoneEnd(null);
        setZoneTankIds([]);
        setZoneSoldierIds([]);
        setZoneEmptyHint(false);
        setZoneMode((prev) => (prev === 'off' ? 'draw' : 'off'));
      } else if (e.code === 'Escape' && zoneMode !== 'off') {
        e.preventDefault();
        e.stopPropagation();
        resetZone();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [zoneMode]);

  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      if (!zoneDrawingRef.current || !zoneStartRef.current || !mapRef.current) return;
      const rect = mapRef.current.getBoundingClientRect();
      const pt = toWorldCoords(e.clientX, e.clientY, rect);
      zoneEndRef.current = pt;
      setZoneEnd(pt);
      const { tankIds, soldierIds } = computeUnitsInBox(zoneStartRef.current, pt);
      setZoneTankIds(tankIds);
      setZoneSoldierIds(soldierIds);
    };

    const onWindowPointerUp = () => {
      if (zoneDrawingRef.current && zoneStartRef.current && zoneEndRef.current) {
        const { tankIds, soldierIds } = computeUnitsInBox(
          zoneStartRef.current,
          zoneEndRef.current
        );
        zoneDrawingRef.current = false;
        zoneStartRef.current = null;
        zoneEndRef.current = null;
        setZoneStart(null);
        setZoneEnd(null);
        setZoneTankIds(tankIds);
        setZoneSoldierIds(soldierIds);
        if (tankIds.length + soldierIds.length > 0) {
          setZoneEmptyHint(false);
          setZoneMode('target');
        } else {
          setZoneEmptyHint(true);
        }
      }
      setDragging(null);
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };
  }, []);

  const dispatchPlacement = (target: Selection, x: number, z: number) => {
    if (!target) return;
    if (target.kind === 'tank') {
      onPlaceAlly(target.id, x, z);
    } else if (target.kind === 'group') {
      onPlaceInfantryGroup(target.group, x, z);
    } else if (target.kind === 'groupRandom') {
      onPlaceInfantryGroup(target.group, x, z, target.count);
    } else {
      onPlaceInfantry(target.id, x, z);
    }
  };

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !mapRef.current) return;
    const rect = mapRef.current.getBoundingClientRect();
    const pt = toWorldCoords(e.clientX, e.clientY, rect);

    if (zoneMode === 'draw') {
      e.preventDefault();
      zoneDrawingRef.current = true;
      zoneStartRef.current = pt;
      zoneEndRef.current = pt;
      setZoneEmptyHint(false);
      setZoneStart(pt);
      setZoneEnd(pt);
      setZoneTankIds([]);
      setZoneSoldierIds([]);
      return;
    }

    if (zoneMode === 'target') {
      e.preventDefault();
      onPlaceZone(zoneTankIds, zoneSoldierIds, pt.x, pt.z);
      resetZone();
      return;
    }

    if (dragging || !selection) return;
    dispatchPlacement(selection, pt.x, pt.z);
  };

  const handleMapPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoneDrawingRef.current || !dragging || !mapRef.current) return;
    const rect = mapRef.current.getBoundingClientRect();
    const { x, z } = toWorldCoords(e.clientX, e.clientY, rect);
    dispatchPlacement(dragging, x, z);
  };

  const handlePointerUp = () => {
    setDragging(null);
  };

  const roleShort: Record<string, string> = {
    commander: 'CMD',
    heavy: 'LRD',
    sniper: 'SNP',
    repair: 'REP',
    scout: 'RPD',
  };

  const selectableTanks = [
    {
      id: 'player',
      name: 'Commandant',
      role: 'commander',
      x: hud.playerX,
      z: hud.playerZ,
      targetX: null as number | null,
      targetZ: null as number | null,
      travelRemaining: 0,
      isRetreating: false,
      stance: 'defense' as AllyTankStance,
      respawnTimer: 0,
      hp: hud.playerHp,
      maxHp: hud.playerMaxHp,
      alive: hud.playerAlive,
    },
    ...hud.allies,
  ];

  const structures = [
    hud.enemyCastle,
    hud.enemyFactories.west,
    hud.enemyFactories.east,
    hud.enemyOutposts.westRear,
    hud.enemyOutposts.eastRear,
    hud.enemyOutposts.west,
    hud.enemyOutposts.east,
    hud.allyOutposts.west,
    hud.allyOutposts.east,
    hud.allyOutposts.westRear,
    hud.allyOutposts.eastRear,
    hud.allyFactories.west,
    hud.allyFactories.east,
    hud.allyCastle,
  ];

  const quickOrders: Array<{ id: SquadOrder; label: string }> = [
    { id: 'west', label: 'Défendre Ouest' },
    { id: 'east', label: 'Défendre Est' },
    { id: 'attack_west', label: 'Attaquer Ouest ennemi' },
    { id: 'attack_east', label: 'Attaquer Est ennemi' },
    { id: 'castle', label: 'Replier au Château' },
    { id: 'follow', label: 'Escorter Commandant' },
  ];

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'rgba(8, 12, 20, 0.78)' }}
      onPointerUp={handlePointerUp}
    >
      <div
        className="w-full max-w-4xl rounded-xl border border-white/15 overflow-hidden flex flex-col max-h-[92vh]"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.96)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-amber-100">
              Carte tactique de déploiement
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Cliquez ou glissez un allié sur la carte, ou appuyez sur{' '}
              <span className="font-semibold text-amber-200">[V]</span> pour encadrer une zone et
              déplacer tous les alliés qu&apos;elle contient.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setZoneStart(null);
                setZoneEnd(null);
                setZoneTankIds([]);
                setZoneSoldierIds([]);
                setZoneMode((prev) => (prev === 'off' ? 'draw' : 'off'));
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border font-semibold text-xs cursor-pointer whitespace-nowrap transition-colors ${
                zoneMode !== 'off'
                  ? 'bg-amber-400 border-amber-200 text-slate-950'
                  : 'bg-slate-800/90 border-white/15 text-amber-200 hover:bg-slate-700'
              }`}
            >
              <BoxSelect className="w-4 h-4" />
              <span>{zoneMode === 'off' ? 'Zone [V]' : 'Annuler [V]'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
            >
              <span>Fermer [F]</span>
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left unit tabs + Center interactive map */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 p-4 gap-4 overflow-auto">
          {/* Left panel: Chars / Soldats tabs + quick orders */}
          <div className="md:w-64 shrink-0 flex flex-col gap-3 min-h-0">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900/90 border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab('tanks')}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'tanks'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                Chars ({selectableTanks.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('soldiers');
                  setSelection({ kind: 'group', group: activeGroup });
                }}
                className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  activeTab === 'soldiers'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                Soldats ({allySoldiers.length})
              </button>
            </div>

            {activeTab === 'tanks' ? (
              <div className="space-y-1.5 overflow-y-auto pr-1 min-h-0">
                {selectableTanks.map((u) => {
                  const active = selection?.kind === 'tank' && selection.id === u.id;
                  const ratio = u.maxHp > 0 ? Math.max(0, Math.min(1, u.hp / u.maxHp)) : 0;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={!u.alive}
                      onClick={() => setSelection({ kind: 'tank', id: u.id })}
                      className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-slate-800/70 border-white/10 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-medium">
                        <span>{u.name}</span>
                        <span className="text-[11px] tabular-nums text-slate-300">
                          {u.alive ? `${u.hp}/${u.maxHp}` : u.respawnTimer > 0 ? `${Math.ceil(u.respawnTimer)}s` : 'HS'}
                        </span>
                      </div>
                      <div className="h-1 w-full rounded bg-slate-900 mt-1.5 overflow-hidden">
                        <div
                          className={`h-full ${u.id === 'player' ? 'bg-amber-400' : 'bg-sky-400'}`}
                          style={{ width: `${ratio * 100}%` }}
                        />
                      </div>
                      {u.alive && u.isRetreating && u.travelRemaining > 0 && (
                        <div className="mt-1 flex items-center justify-between text-[10px] font-medium text-sky-300">
                          <span>Retraite en cours</span>
                          <span className="tabular-nums">{u.travelRemaining.toFixed(1)}s</span>
                        </div>
                      )}
                      {u.id !== 'player' && (
                        <div className="mt-2 grid grid-cols-2 gap-1">
                          <span
                            role="button"
                            tabIndex={u.alive ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!u.alive) return;
                              setSelection({ kind: 'tank', id: u.id });
                              onSetAllyStance(u.id, 'defense');
                            }}
                            onKeyDown={(e) => {
                              if (!u.alive || (e.key !== 'Enter' && e.key !== ' ')) return;
                              e.stopPropagation();
                              setSelection({ kind: 'tank', id: u.id });
                              onSetAllyStance(u.id, 'defense');
                            }}
                            title="Défendre nos avant-postes puis notre château"
                            className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[10px] font-semibold transition-colors ${
                              u.stance === 'defense'
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-slate-900/80 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            <Shield className="w-2.5 h-2.5" />
                            <span>Défense</span>
                          </span>
                          <span
                            role="button"
                            tabIndex={u.alive ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!u.alive) return;
                              setSelection({ kind: 'tank', id: u.id });
                              onSetAllyStance(u.id, 'attack');
                            }}
                            onKeyDown={(e) => {
                              if (!u.alive || (e.key !== 'Enter' && e.key !== ' ')) return;
                              e.stopPropagation();
                              setSelection({ kind: 'tank', id: u.id });
                              onSetAllyStance(u.id, 'attack');
                            }}
                            title="Attaquer les défenses ennemies (avant-postes puis château)"
                            className={`inline-flex items-center justify-center gap-1 py-1 rounded text-[10px] font-semibold transition-colors ${
                              u.stance === 'attack'
                                ? 'bg-orange-500 text-slate-950'
                                : 'bg-slate-900/80 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            <Crosshair className="w-2.5 h-2.5" />
                            <span>Attaque</span>
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col min-h-0 flex-1 gap-1.5">
                <div className="grid grid-cols-3 gap-1">
                  {(['alpha', 'bravo', 'charlie'] as InfantryGroup[]).map((grp) => {
                    const aliveCount = allySoldiers.filter((s) => s.group === grp && s.alive).length;
                    const isCurrent = activeGroup === grp;
                    return (
                      <button
                        key={grp}
                        type="button"
                        onClick={() => {
                          setActiveGroup(grp);
                          setSelection({ kind: 'group', group: grp });
                        }}
                        className={`py-1 px-1 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? GROUP_META[grp].activeClass
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {GROUP_META[grp].label} ({aliveCount})
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setSelection({ kind: 'group', group: activeGroup })}
                    className={`py-1.5 px-2 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer leading-tight ${
                      selection?.kind === 'group' && selection.group === activeGroup
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                        : 'bg-slate-800/70 border-white/10 text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    Tout {GROUP_META[activeGroup].label} (15)
                  </button>
                  <div
                    className={`flex items-center justify-between gap-0.5 px-1.5 py-1 rounded-md border transition-colors ${
                      selection?.kind === 'groupRandom' && selection.group === activeGroup
                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                        : 'bg-slate-800/70 border-white/10 text-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSelection({
                          kind: 'groupRandom',
                          group: activeGroup,
                          count: randomCount,
                        })
                      }
                      title="Déployer un nombre aléatoire de soldats de ce groupe"
                      className="text-[10px] font-semibold cursor-pointer hover:text-amber-200 truncate"
                    >
                      Aléa.
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={15}
                        value={randomCount}
                        onFocus={() =>
                          setSelection({
                            kind: 'groupRandom',
                            group: activeGroup,
                            count: randomCount,
                          })
                        }
                        onChange={(e) => {
                          const v = Math.max(1, Math.min(15, Number(e.target.value) || 1));
                          setRandomCount(v);
                          setSelection({ kind: 'groupRandom', group: activeGroup, count: v });
                        }}
                        aria-label="Nombre de soldats aléatoires à déployer"
                        className="w-8 bg-slate-950/90 border border-white/15 rounded px-0.5 py-0.5 text-center text-[10px] font-bold tabular-nums text-white focus:outline-none focus:border-amber-400"
                      />
                      <span className="text-[10px] font-semibold text-slate-400 tabular-nums">/15</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-300 px-0.5">
                  {(['antitank', 'sniper', 'medic', 'assault'] as InfantrySkill[]).map((sk) => (
                    <div key={sk} className="flex items-center gap-1">
                      <span
                        className={`inline-flex items-center justify-center px-1 py-0.5 rounded border text-[9px] font-bold ${SKILL_META[sk].badgeClass}`}
                      >
                        {SKILL_META[sk].code}
                      </span>
                      <span>{SKILL_META[sk].label}</span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 overflow-y-auto pr-1 min-h-0 flex-1 max-h-[300px]">
                  {visibleGroupSoldiers.map((sq) => {
                    const active = selection?.kind === 'infantry' && selection.id === sq.id;
                    const ratio = sq.maxHp > 0 ? Math.max(0, Math.min(1, sq.hp / sq.maxHp)) : 0;
                    const meta = SKILL_META[sq.skill];
                    return (
                      <button
                        key={sq.id}
                        type="button"
                        disabled={!sq.alive}
                        onClick={() => setSelection({ kind: 'infantry', id: sq.id })}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-400 text-white'
                            : 'bg-slate-800/70 border-white/10 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5 text-[11px] font-medium">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`shrink-0 px-1 py-0.5 rounded border text-[9px] font-bold leading-none ${meta.badgeClass}`}
                            >
                              {meta.code}
                            </span>
                            <span className="truncate">{sq.name}</span>
                          </div>
                          <span className="shrink-0 text-[10px] tabular-nums text-slate-300">
                            {sq.alive
                              ? `${sq.hp}`
                              : sq.respawnTimer > 0
                              ? `${Math.ceil(sq.respawnTimer)}s`
                              : 'HS'}
                          </span>
                        </div>
                        <div className="h-1 w-full rounded bg-slate-900 mt-1 overflow-hidden">
                          <div
                            className={`h-full ${
                              sq.skill === 'antitank'
                                ? 'bg-orange-400'
                                : sq.skill === 'sniper'
                                ? 'bg-purple-400'
                                : sq.skill === 'medic'
                                ? 'bg-emerald-400'
                                : 'bg-sky-400'
                            }`}
                            style={{ width: `${ratio * 100}%` }}
                          />
                        </div>
                        {sq.alive && sq.isRetreating && sq.travelRemaining > 0 && (
                          <div className="mt-0.5 flex items-center justify-between text-[10px] font-medium text-amber-200">
                            <span>Déplacement</span>
                            <span className="tabular-nums">{sq.travelRemaining.toFixed(1)}s</span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-white/10 pt-3 shrink-0">
              <div className="text-xs font-semibold text-slate-300 mb-2">
                Ordres globaux (chars)
              </div>
              <div className="grid grid-cols-2 md:grid-cols-1 gap-1.5">
                {quickOrders.map((qo) => (
                  <button
                    key={qo.id}
                    type="button"
                    onClick={() => onSetOrder(qo.id)}
                    className={`px-2.5 py-1.5 rounded-md text-xs text-left transition-colors cursor-pointer ${
                      hud.order === qo.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {qo.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Interactive Top-Down Tactical Map */}
          <div className="flex-1 flex items-center justify-center">
            <div
              ref={mapRef}
              onPointerDown={handleMapPointerDown}
              onPointerMove={handleMapPointerMove}
              className="relative w-full max-w-[290px] sm:max-w-[310px] aspect-[1/2.46] max-h-[72vh] rounded-xl border border-white/20 overflow-hidden cursor-crosshair touch-none select-none"
              style={{
                background:
                  'linear-gradient(180deg, #3b2d2d 0%, #3d4b37 26%, #4a5d40 50%, #3c4f3d 74%, #2c3e52 100%)',
              }}
            >
              {/* Subtle tactical road SVG */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                {/* Valley grid lines */}
                {[20, 40, 50, 60, 80].map((p) => (
                  <line
                    key={`h${p}`}
                    x1={0}
                    y1={p}
                    x2={100}
                    y2={p}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.3"
                  />
                ))}
                {[25, 50, 75].map((p) => (
                  <line
                    key={`v${p}`}
                    x1={p}
                    y1={0}
                    x2={p}
                    y2={100}
                    stroke="rgba(255,255,255,0.08)"
                    strokeWidth="0.3"
                  />
                ))}

                {/* Equal-radius outpost defense arcs (R = 260 m around each castle!) */}
                <ellipse
                  cx={toSvgX(0)}
                  cy={toSvgY(WORLD_CONFIG.allyCastlePos.z)}
                  rx={(260 / (MAX_X - MIN_X)) * 100}
                  ry={(260 / (MAX_Z - MIN_Z)) * 100}
                  fill="none"
                  stroke="rgba(56, 189, 248, 0.28)"
                  strokeWidth="0.45"
                  strokeDasharray="1.8 1.4"
                />
                <ellipse
                  cx={toSvgX(0)}
                  cy={toSvgY(WORLD_CONFIG.enemyCastlePos.z)}
                  rx={(260 / (MAX_X - MIN_X)) * 100}
                  ry={(260 / (MAX_Z - MIN_Z)) * 100}
                  fill="none"
                  stroke="rgba(248, 113, 113, 0.28)"
                  strokeWidth="0.45"
                  strokeDasharray="1.8 1.4"
                />

                {/* Diagonal spoke roads to 45° diagonal outposts & outer flank links */}
                {[
                  [WORLD_CONFIG.allyCastlePos, WORLD_CONFIG.allyWestRearOutpostPos],
                  [WORLD_CONFIG.allyCastlePos, WORLD_CONFIG.allyEastRearOutpostPos],
                  [WORLD_CONFIG.allyWestRearOutpostPos, WORLD_CONFIG.allyWestOutpostPos],
                  [WORLD_CONFIG.allyEastRearOutpostPos, WORLD_CONFIG.allyEastOutpostPos],
                  [WORLD_CONFIG.enemyCastlePos, WORLD_CONFIG.enemyWestRearOutpostPos],
                  [WORLD_CONFIG.enemyCastlePos, WORLD_CONFIG.enemyEastRearOutpostPos],
                  [WORLD_CONFIG.enemyWestRearOutpostPos, WORLD_CONFIG.enemyWestOutpostPos],
                  [WORLD_CONFIG.enemyEastRearOutpostPos, WORLD_CONFIG.enemyEastOutpostPos],
                  [WORLD_CONFIG.enemyWestRearOutpostPos, WORLD_CONFIG.allyWestRearOutpostPos],
                  [WORLD_CONFIG.enemyEastRearOutpostPos, WORLD_CONFIG.allyEastRearOutpostPos],
                  [WORLD_CONFIG.allyFactoryWestPos, { x: -42, z: 320 }],
                  [WORLD_CONFIG.allyFactoryEastPos, { x: 42, z: 320 }],
                  [WORLD_CONFIG.enemyFactoryWestPos, { x: -42, z: -320 }],
                  [WORLD_CONFIG.enemyFactoryEastPos, { x: 42, z: -320 }],
                ].map(([a, b], idx) => (
                  <line
                    key={`diag-${idx}`}
                    x1={toSvgX(a.x)}
                    y1={toSvgY(a.z)}
                    x2={toSvgX(b.x)}
                    y2={toSvgY(b.z)}
                    stroke="rgba(232, 218, 190, 0.52)"
                    strokeWidth="1.6"
                  />
                ))}

                {/* Main 3-lane highway network spanning the tripled 1 km valley */}
                <path
                  d={`M ${toSvgX(0)} ${toSvgY(-449)} L ${toSvgX(-42)} ${toSvgY(-320)} L ${toSvgX(-42)} ${toSvgY(-200)} L ${toSvgX(-42)} ${toSvgY(0)} L ${toSvgX(-42)} ${toSvgY(200)} L ${toSvgX(-42)} ${toSvgY(320)} L ${toSvgX(0)} ${toSvgY(449)}`}
                  fill="none"
                  stroke="rgba(236, 222, 195, 0.6)"
                  strokeWidth="2.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={`M ${toSvgX(0)} ${toSvgY(-449)} L ${toSvgX(42)} ${toSvgY(-320)} L ${toSvgX(42)} ${toSvgY(-200)} L ${toSvgX(42)} ${toSvgY(0)} L ${toSvgX(42)} ${toSvgY(200)} L ${toSvgX(42)} ${toSvgY(320)} L ${toSvgX(0)} ${toSvgY(449)}`}
                  fill="none"
                  stroke="rgba(236, 222, 195, 0.6)"
                  strokeWidth="2.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <line
                  x1={toSvgX(0)}
                  y1={toSvgY(-449)}
                  x2={toSvgX(0)}
                  y2={toSvgY(449)}
                  stroke="rgba(236, 222, 195, 0.52)"
                  strokeWidth="2.3"
                />
                {[-320, -200, 0, 200, 320].map((cz) => (
                  <line
                    key={`cr${cz}`}
                    x1={toSvgX(-52)}
                    y1={toSvgY(cz)}
                    x2={toSvgX(52)}
                    y2={toSvgY(cz)}
                    stroke="rgba(232, 218, 190, 0.48)"
                    strokeWidth="1.6"
                  />
                ))}

                {/* Active retreat/deployment route lines for allied tanks */}
                {hud.allies.map((u) => {
                  if (!u.alive || u.targetX === null || u.targetZ === null) return null;
                  const dist = Math.hypot(u.targetX - u.x, u.targetZ - u.z);
                  if (dist < 2.5) return null;
                  return (
                    <line
                      key={`route-${u.id}`}
                      x1={toSvgX(u.x)}
                      y1={toSvgY(u.z)}
                      x2={toSvgX(u.targetX)}
                      y2={toSvgY(u.targetZ)}
                      stroke={u.isRetreating ? 'rgba(56, 189, 248, 0.92)' : 'rgba(56, 189, 248, 0.45)'}
                      strokeWidth="0.9"
                      strokeDasharray="2.2 1.6"
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Active route lines for placed/retreating allied soldiers */}
                {allySoldiers.map((sq) => {
                  if (!sq.alive || sq.targetX === null || sq.targetZ === null) return null;
                  const dist = Math.hypot(sq.targetX - sq.x, sq.targetZ - sq.z);
                  if (dist < 2.5) return null;
                  return (
                    <line
                      key={`inf-route-${sq.id}`}
                      x1={toSvgX(sq.x)}
                      y1={toSvgY(sq.z)}
                      x2={toSvgX(sq.targetX)}
                      y2={toSvgY(sq.targetZ)}
                      stroke={SKILL_META[sq.skill].stroke}
                      strokeWidth="0.6"
                      strokeDasharray="1.8 1.4"
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>

              {/* Base Zone labels */}
              <div className="pointer-events-none absolute top-2 left-3 text-[10px] font-semibold text-red-200/80">
                Base ennemie
              </div>
              <div className="pointer-events-none absolute bottom-2 left-3 text-[10px] font-semibold text-sky-200/80">
                Base alliée
              </div>

              {/* Structures (Castles, Factories & Outposts) */}
              {structures.map((s) => {
                const isCastle = s.id.includes('castle');
                const isFactory = s.id.includes('factory');
                const isEnemy = s.team === 'enemy';
                return (
                  <div
                    key={s.id}
                    title={`${s.label} (${s.destroyed ? 'Détruit' : `${s.hp}/${s.maxHp}`})`}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                    style={{ left: `${toSvgX(s.x)}%`, top: `${toSvgY(s.z)}%` }}
                  >
                    <div
                      className={`flex items-center justify-center border ${
                        isCastle
                          ? 'w-11 h-8 rounded'
                          : isFactory
                          ? 'w-8 h-6 rounded-sm'
                          : 'w-7 h-7 rounded-full'
                      } ${
                        s.destroyed
                          ? 'bg-slate-900/80 border-slate-600 text-slate-500'
                          : isFactory
                          ? isEnemy
                            ? 'bg-rose-950/95 border-amber-400 text-amber-200'
                            : 'bg-cyan-950/95 border-amber-300 text-amber-200'
                          : isEnemy
                          ? 'bg-red-900/90 border-red-400 text-red-100'
                          : 'bg-blue-900/90 border-sky-400 text-sky-100'
                      }`}
                    >
                      {s.shielded && !s.destroyed ? (
                        <Shield className="w-3.5 h-3.5" />
                      ) : (
                        <span className="text-[8px] font-bold">
                          {s.destroyed ? '✕' : isCastle ? 'CH' : isFactory ? 'US' : 'AP'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Deployed allied defensive barrages */}
              {hud.barrages.map((b) => (
                <div
                  key={b.id}
                  title={`Barrage (${b.hp}/${b.maxHp})`}
                  className="pointer-events-none absolute rounded-sm border border-amber-200 bg-amber-500/90 shadow-sm"
                  style={{
                    left: `${toSvgX(b.x)}%`,
                    top: `${toSvgY(b.z)}%`,
                    width: '26px',
                    height: '5px',
                    transform: `translate(-50%, -50%) rotate(${(-b.angle * 180) / Math.PI}deg)`,
                  }}
                />
              ))}

              {/* Enemy soldier markers (small rose diamonds) */}
              {enemySoldiers.map((sq) => {
                if (!sq.alive) return null;
                return (
                  <div
                    key={`inf-e-${sq.id}`}
                    title={`${sq.name} (${sq.hp}/${sq.maxHp})`}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-rose-400 border border-black/60"
                    style={{ left: `${toSvgX(sq.x)}%`, top: `${toSvgY(sq.z)}%` }}
                  />
                );
              })}

              {/* Enemy tank dots */}
              {hud.enemyUnits.map((en) => (
                <div
                  key={en.id}
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-sm rotate-45 border border-black/50 ${
                    en.kind === 'siege'
                      ? 'w-3.5 h-3.5 bg-red-600'
                      : en.kind === 'defender'
                      ? 'w-3 h-3 bg-orange-500'
                      : 'w-2.5 h-2.5 bg-red-400'
                  }`}
                  style={{ left: `${toSvgX(en.x)}%`, top: `${toSvgY(en.z)}%` }}
                />
              ))}

              {/* Soldier waypoint pins & remaining travel times */}
              {allySoldiers.map((sq) => {
                if (!sq.alive || sq.targetX === null || sq.targetZ === null) return null;
                const meta = SKILL_META[sq.skill];
                return (
                  <div
                    key={`inf-pin-${sq.id}`}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5"
                    style={{ left: `${toSvgX(sq.targetX)}%`, top: `${toSvgY(sq.targetZ)}%` }}
                  >
                    <div className={`w-2.5 h-2.5 rounded-full border ${meta.pinBorder}`} />
                    {sq.isRetreating && sq.travelRemaining > 0 && (
                      <span className="px-1 py-0.5 rounded bg-slate-950/90 border border-white/20 text-[8px] font-semibold text-slate-100 tabular-nums whitespace-nowrap">
                        {sq.travelRemaining.toFixed(1)}s
                      </span>
                    )}
                  </div>
                );
              })}

              {/* Tank destination pin markers & remaining retreat times */}
              {hud.allies.map((u) => {
                if (!u.alive || u.targetX === null || u.targetZ === null) return null;
                return (
                  <div
                    key={`pin-${u.id}`}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5"
                    style={{ left: `${toSvgX(u.targetX)}%`, top: `${toSvgY(u.targetZ)}%` }}
                  >
                    <div className="w-3.5 h-3.5 rounded-full border-2 border-sky-300 bg-sky-500/35" />
                    {u.isRetreating && u.travelRemaining > 0 && (
                      <span className="px-1 py-0.5 rounded bg-slate-950/90 border border-sky-400/50 text-[9px] font-semibold text-sky-200 tabular-nums whitespace-nowrap">
                        {u.travelRemaining.toFixed(1)}s
                      </span>
                    )}
                  </div>
                );
              })}

              {/* Allied skilled soldier markers (clickable & draggable just like tanks!) */}
              {allySoldiers.map((sq) => {
                if (!sq.alive) return null;
                const inZone = zoneSoldierIds.includes(sq.id);
                const isSelected =
                  inZone ||
                  (selection?.kind === 'infantry' && selection.id === sq.id) ||
                  ((selection?.kind === 'group' || selection?.kind === 'groupRandom') &&
                    selection.group === sq.group);
                const meta = SKILL_META[sq.skill];
                return (
                  <button
                    key={`inf-a-${sq.id}`}
                    type="button"
                    title={`${sq.name} — ${meta.label} (${sq.hp}/${sq.maxHp})`}
                    onPointerDown={(e) => {
                      if (zoneMode !== 'off') return;
                      e.stopPropagation();
                      setActiveTab('soldiers');
                      setActiveGroup(sq.group);
                      setSelection({ kind: 'infantry', id: sq.id });
                      setDragging({ kind: 'infantry', id: sq.id });
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none z-10 ${
                      zoneMode !== 'off' ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
                    }`}
                    style={{ left: `${toSvgX(sq.x)}%`, top: `${toSvgY(sq.z)}%` }}
                  >
                    <div
                      className={`w-2.5 h-2.5 rounded-full border shadow transition-transform ${
                        meta.mapClass
                      } ${
                        inZone
                          ? 'scale-150 ring-2 ring-amber-300'
                          : isSelected
                          ? 'scale-125 ring-1 ring-white/90'
                          : ''
                      }`}
                    />
                  </button>
                );
              })}

              {/* Allied Tank markers (click or drag to set retreat waypoint) */}
              {selectableTanks.map((u) => {
                if (!u.alive) return null;
                const inZone = zoneTankIds.includes(u.id);
                const isSelected = inZone || (selection?.kind === 'tank' && selection.id === u.id);
                const isCmd = u.id === 'player';
                return (
                  <button
                    key={u.id}
                    type="button"
                    onPointerDown={(e) => {
                      if (zoneMode !== 'off') return;
                      e.stopPropagation();
                      setActiveTab('tanks');
                      setSelection({ kind: 'tank', id: u.id });
                      setDragging({ kind: 'tank', id: u.id });
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center focus:outline-none z-20 ${
                      zoneMode !== 'off' ? 'pointer-events-none' : 'cursor-grab active:cursor-grabbing'
                    }`}
                    style={{ left: `${toSvgX(u.x)}%`, top: `${toSvgY(u.z)}%` }}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center text-[9px] font-bold border-2 shadow-md transition-transform ${
                        inZone
                          ? 'scale-115 ring-2 ring-amber-300'
                          : isSelected
                          ? 'scale-115 ring-2 ring-white/80'
                          : ''
                      } ${
                        isCmd
                          ? 'bg-amber-400 border-amber-100 text-slate-950'
                          : u.stance === 'attack'
                          ? 'bg-orange-500 border-orange-100 text-slate-950'
                          : 'bg-sky-500 border-sky-100 text-slate-950'
                      }`}
                    >
                      {roleShort[u.role] ?? 'TK'}
                    </div>
                  </button>
                );
              })}

              {/* Player 2 Commander marker in 2-player split-screen mode */}
              {hud.playerMode === 'coop2p' && hud.player2Alive && (
                <div
                  title={`Commandant J2 (${hud.player2Hp}/${hud.player2MaxHp})`}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-[9px] font-bold border-2 bg-emerald-400 border-emerald-100 text-slate-950 shadow-md z-20"
                  style={{ left: `${toSvgX(hud.player2X)}%`, top: `${toSvgY(hud.player2Z)}%` }}
                >
                  J2
                </div>
              )}

              {/* [V] Zone mode overlay banner & drawn selection rectangle */}
              {zoneMode !== 'off' && (
                <div className="pointer-events-none absolute top-2 inset-x-2 z-30 flex justify-center">
                  <div className="px-2.5 py-1 rounded-md bg-slate-950/95 border border-amber-400/70 text-[10px] font-semibold text-amber-200 text-center">
                    {zoneMode === 'draw'
                      ? zoneStart
                        ? `${zoneTankIds.length} char(s) · ${zoneSoldierIds.length} soldat(s) dans la zone`
                        : zoneEmptyHint
                        ? 'Aucun allié dans ce cadre — réessayez'
                        : 'Glissez un rectangle autour des alliés'
                      : `${zoneTankIds.length} char(s) · ${zoneSoldierIds.length} soldat(s) — cliquez la destination`}
                  </div>
                </div>
              )}

              {zoneMode === 'draw' && zoneStart && zoneEnd && (
                <div
                  className="pointer-events-none absolute z-30 border-2 border-dashed border-amber-300 rounded-sm"
                  style={{
                    backgroundColor: 'rgba(251, 191, 36, 0.22)',
                    left: `${Math.min(toSvgX(zoneStart.x), toSvgX(zoneEnd.x))}%`,
                    top: `${Math.min(toSvgY(zoneStart.z), toSvgY(zoneEnd.z))}%`,
                    width: `${Math.abs(toSvgX(zoneEnd.x) - toSvgX(zoneStart.x))}%`,
                    height: `${Math.abs(toSvgY(zoneEnd.z) - toSvgY(zoneStart.z))}%`,
                  }}
                />
              )}

              {zoneMode !== 'off' && (
                <div className="absolute inset-0 z-[25] cursor-crosshair" />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
