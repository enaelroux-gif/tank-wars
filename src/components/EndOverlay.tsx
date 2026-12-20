import { Home, RotateCcw, Shield, Trophy } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface EndOverlayProps {
  hud: HudSnapshot;
  onRestart: () => void;
  onReturnToMenu: () => void;
}

export function EndOverlay({ hud, onRestart, onReturnToMenu }: EndOverlayProps) {
  const isVictory = hud.mode === 'victory';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-slate-950/60">
      <div
        className="w-full max-w-md rounded-xl border border-white/15 px-7 py-7 text-center"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.94)' }}
      >
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-full mb-3 bg-white/10">
          {isVictory ? (
            <Trophy className="w-6 h-6 text-amber-400" />
          ) : (
            <Shield className="w-6 h-6 text-red-400" />
          )}
        </div>

        <h2 className="font-display text-3xl font-bold text-slate-50">
          {isVictory ? 'Victoire !' : 'Défaite'}
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          {isVictory
            ? 'Votre escadron de chars a brisé les deux avant-postes et détruit le château ennemi.'
            : 'Vos avant-postes et votre château allié sont tombés sous l’assaut ennemi.'}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 text-left border-t border-b border-white/10 py-4 text-sm">
          <div>
            <div className="text-xs text-slate-400">Score</div>
            <div className="font-semibold text-amber-300 text-lg tabular-nums">{hud.score}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Record</div>
            <div className="font-semibold text-slate-100 text-lg tabular-nums">{hud.bestScore}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Chars ennemis détruits</div>
            <div className="font-medium text-slate-100 tabular-nums">{hud.enemiesKilled}</div>
          </div>
          <div>
            <div className="text-xs text-slate-400">Vague atteinte</div>
            <div className="font-medium text-slate-100 tabular-nums">{hud.wave}</div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center gap-3 text-xs text-slate-300">
          <span>
            Avant-postes alliés :{' '}
            {Number(!hud.allyOutposts.west.destroyed) + Number(!hud.allyOutposts.east.destroyed)}/2
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Avant-postes ennemis :{' '}
            {Number(!hud.enemyOutposts.west.destroyed) + Number(!hud.enemyOutposts.east.destroyed)}/2
          </span>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center justify-center gap-2 w-full px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Rejouer ({hud.playerMode === 'coop2p' ? '2 Joueurs' : '1 Joueur'})</span>
          </button>
          <button
            type="button"
            onClick={onReturnToMenu}
            className="inline-flex items-center justify-center gap-2 w-full px-6 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs transition-colors cursor-pointer border border-white/10"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Menu (1J / 2J)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
