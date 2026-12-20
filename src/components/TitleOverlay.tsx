import { Play, Users } from 'lucide-react';

interface TitleOverlayProps {
  bestScore: number;
  onStartSolo: () => void;
  onStartCoop: () => void;
}

export function TitleOverlay({ bestScore, onStartSolo, onStartCoop }: TitleOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between py-10 px-6">
      <div
        className="flex flex-col items-center text-center px-7 py-5 rounded-xl border border-white/15"
        style={{ backgroundColor: 'rgba(15, 23, 42, 0.76)' }}
      >
        <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-amber-100 text-balance">
          Bastion des Deux Tours
        </h1>
        <p className="mt-2.5 max-w-xl text-sm sm:text-base text-slate-200 leading-relaxed">
          Deux armées de chars s&apos;affrontent : détruisez les avant-postes ennemis pour briser
          le bouclier de leur château — seul ou à deux sur écran partagé.
        </p>
      </div>

      <div className="pointer-events-auto flex flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onStartSolo}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-semibold text-base transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 shadow-lg"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>1 Joueur</span>
          </button>

          <button
            type="button"
            onClick={onStartCoop}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 font-semibold text-base transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 shadow-lg"
          >
            <Users className="w-5 h-5" />
            <span>2 Joueurs · Écran partagé</span>
          </button>
        </div>

        <div
          className="flex flex-col items-center gap-1 text-xs text-slate-200 px-4 py-2.5 rounded-lg border border-white/10"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.8)' }}
        >
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span className="font-semibold text-amber-300">J1 :</span>
            <span>ZQSD : Conduire</span>
            <span aria-hidden="true">·</span>
            <span>Clic / Espace : Tirer</span>
            <span aria-hidden="true">·</span>
            <span>E : Barrage</span>
            <span aria-hidden="true">·</span>
            <span>F : Carte</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <span className="font-semibold text-emerald-300">J2 (2 joueurs) :</span>
            <span>Flèches : Conduire</span>
            <span aria-hidden="true">·</span>
            <span>Entrée / Fin : Tirer</span>
            <span aria-hidden="true">·</span>
            <span>L / Ctrl droit : Barrage</span>
            {bestScore > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-300 tabular-nums">Record : {bestScore}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
