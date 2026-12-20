import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { MinigameProps } from "./registry";

function randomRgb() {
  return {
    r: Math.floor(Math.random() * 256),
    g: Math.floor(Math.random() * 256),
    b: Math.floor(Math.random() * 256),
  };
}

function similarityScore(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
) {
  const dist = Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
  const maxDist = Math.sqrt(255 ** 2 * 3);
  return Math.max(0, Math.round((1 - dist / maxDist) * 1000));
}

export default function ColorMatchGame({ config, onFinish }: MinigameProps) {
  const totalRounds = Math.max(1, Number(config?.rounds ?? 3) || 3);
  const startedAtRef = useRef(Date.now());

  const [round, setRound] = useState(1);
  const [target, setTarget] = useState(() => randomRgb());
  const [guess, setGuess] = useState({ r: 128, g: 128, b: 128 });
  const [scores, setScores] = useState<number[]>([]);

  const targetCss = useMemo(
    () => `rgb(${target.r}, ${target.g}, ${target.b})`,
    [target],
  );
  const guessCss = useMemo(
    () => `rgb(${guess.r}, ${guess.g}, ${guess.b})`,
    [guess],
  );

  function handleConfirmRound() {
    const roundScore = similarityScore(target, guess);
    const nextScores = [...scores, roundScore];

    if (round < totalRounds) {
      setScores(nextScores);
      setRound((prev) => prev + 1);
      setTarget(randomRgb());
      setGuess({ r: 128, g: 128, b: 128 });
      return;
    }

    const avgScore = Math.round(
      nextScores.reduce((acc, n) => acc + n, 0) / nextScores.length,
    );
    onFinish({
      score: avgScore,
      durationMs: Date.now() - startedAtRef.current,
      accuracy: avgScore / 10,
    });
  }

  return (
    <div className="space-y-4 rounded-3xl border bg-card/80 p-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Ronda {round} de {totalRounds}</span>
        <span>Escala: 0–1000</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5 text-center">
          <div className="h-24 w-full rounded-2xl border" style={{ backgroundColor: targetCss }} />
          <p className="text-xs font-medium">Objetivo</p>
        </div>
        <div className="space-y-1.5 text-center">
          <div className="h-24 w-full rounded-2xl border" style={{ backgroundColor: guessCss }} />
          <p className="text-xs font-medium">Tu mezcla</p>
        </div>
      </div>

      {(["r", "g", "b"] as const).map((channel) => (
        <label key={channel} className="block space-y-1 text-xs">
          <span className="uppercase">{channel}: {guess[channel]}</span>
          <input
            type="range"
            min={0}
            max={255}
            value={guess[channel]}
            onChange={(e) =>
              setGuess((prev) => ({ ...prev, [channel]: Number(e.target.value) }))
            }
            className="w-full"
          />
        </label>
      ))}

      <Button type="button" onClick={handleConfirmRound} className="w-full rounded-full">
        {round < totalRounds ? "Siguiente ronda" : "Terminar y guardar puntaje"}
      </Button>
    </div>
  );
}
