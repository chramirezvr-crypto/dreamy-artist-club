import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const val = clamp(v, 0, 100) / 100;
  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max * 100;
  const s = max === 0 ? 0 : (d / max) * 100;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h, s, v };
}

export function IbisColorPickerModal({
  open,
  title = "Seleccionar color",
  value,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title?: string;
  value: string;
  onClose: () => void;
  onConfirm: (hex: string) => void;
}) {
  const initial = hexToHsv(value) ?? { h: 270, s: 65, v: 85 };
  const [hue, setHue] = useState(initial.h);
  const [sat, setSat] = useState(initial.s);
  const [val, setVal] = useState(initial.v);
  const [hexInput, setHexInput] = useState(
    value.startsWith("#") ? value.toUpperCase() : `#${value.toUpperCase()}`,
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<"ring" | "diamond" | null>(null);

  useEffect(() => {
    if (!open) return;
    const parsed = hexToHsv(value) ?? { h: 270, s: 65, v: 85 };
    setHue(parsed.h);
    setSat(parsed.s);
    setVal(parsed.v);
    setHexInput(value.startsWith("#") ? value.toUpperCase() : `#${value.toUpperCase()}`);
  }, [open, value]);

  const currentHex = hsvToHex(hue, sat, val);

  useEffect(() => {
    setHexInput(currentHex);
  }, [currentHex]);

  // Dibuja rueda H + rombo SV estilo ibisPaint
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const size = 260;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const outerR = 122;
    const innerR = 94;

    ctx.clearRect(0, 0, size, size);

    // Anillo de tono
    for (let deg = 0; deg < 360; deg += 1) {
      const a0 = ((deg - 0.8) * Math.PI) / 180;
      const a1 = ((deg + 0.8) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a0) * innerR, cy + Math.sin(a0) * innerR);
      ctx.arc(cx, cy, outerR, a0, a1);
      ctx.arc(cx, cy, innerR, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = `hsl(${deg}, 100%, 50%)`;
      ctx.fill();
    }

    // Rombo interior (S en X, V en Y rotado 45°)
    const boxR = innerR - 12;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    const half = boxR * 0.72;

    const gradH = ctx.createLinearGradient(-half, 0, half, 0);
    gradH.addColorStop(0, "#FFFFFF");
    gradH.addColorStop(1, `hsl(${hue}, 100%, 50%)`);
    ctx.fillStyle = gradH;
    ctx.fillRect(-half, -half, half * 2, half * 2);

    const gradV = ctx.createLinearGradient(0, -half, 0, half);
    gradV.addColorStop(0, "rgba(0,0,0,0)");
    gradV.addColorStop(1, "#000000");
    ctx.fillStyle = gradV;
    ctx.fillRect(-half, -half, half * 2, half * 2);

    // Cursor en rombo
    const px = -half + (sat / 100) * half * 2;
    const py = half - (val / 100) * half * 2;
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.restore();

    // Cursor en anillo
    const rad = (hue * Math.PI) / 180;
    const midR = (outerR + innerR) / 2;
    const rx = cx + Math.cos(rad) * midR;
    const ry = cy + Math.sin(rad) * midR;
    ctx.beginPath();
    ctx.arc(rx, ry, 9, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
  }, [open, hue, sat, val]);

  function updateFromPointer(e: React.PointerEvent<HTMLCanvasElement>, start: boolean) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const size = rect.width;
    const cx = size / 2;
    const cy = size / 2;
    const x = e.clientX - rect.left - cx;
    const y = e.clientY - rect.top - cy;
    const dist = Math.hypot(x, y);
    const innerR = (94 / 260) * size;

    if (start) {
      modeRef.current = dist >= innerR - 6 ? "ring" : "diamond";
    }

    if (modeRef.current === "ring") {
      const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      setHue(deg);
    } else if (modeRef.current === "diamond") {
      const cos = Math.cos(-Math.PI / 4);
      const sin = Math.sin(-Math.PI / 4);
      const rx = x * cos - y * sin;
      const ry = x * sin + y * cos;
      const half = ((innerR - 12) * 0.72);
      setSat(clamp(((rx + half) / (half * 2)) * 100, 0, 100));
      setVal(clamp(((half - ry) / (half * 2)) * 100, 0, 100));
    }
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-3xl border bg-card p-5 text-card-foreground shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">{title}</h3>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>

        {/* Vista previa Actual / Nuevo */}
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border">
          <div className="h-9" style={{ backgroundColor: value }} title="Actual" />
          <div className="h-9" style={{ backgroundColor: currentHex }} title="Nuevo" />
        </div>

        {/* Rueda + Rombo */}
        <div className="flex justify-center">
          <canvas
            ref={canvasRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              updateFromPointer(e, true);
            }}
            onPointerMove={(e) => {
              if (modeRef.current) updateFromPointer(e, false);
            }}
            onPointerUp={() => {
              modeRef.current = null;
            }}
            className="size-[260px] touch-none select-none rounded-full"
          />
        </div>

        {/* Barras Tono, Saturación, Luminosidad/Valor */}
        <div className="space-y-2.5">
          {[
            {
              label: "Tono",
              val: Math.round(hue),
              max: 360,
              unit: "°",
              bg: "linear-gradient(90deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red)",
              onChange: (n: number) => setHue(clamp(n, 0, 360)),
            },
            {
              label: "Saturación",
              val: Math.round(sat),
              max: 100,
              unit: "%",
              bg: `linear-gradient(90deg, ${hsvToHex(hue, 0, val)}, ${hsvToHex(hue, 100, val)})`,
              onChange: (n: number) => setSat(clamp(n, 0, 100)),
            },
            {
              label: "Luminosidad",
              val: Math.round(val),
              max: 100,
              unit: "%",
              bg: `linear-gradient(90deg, #000000, ${hsvToHex(hue, sat, 100)})`,
              onChange: (n: number) => setVal(clamp(n, 0, 100)),
            },
          ].map((bar) => (
            <div key={bar.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{bar.label}</span>
                <span>
                  {bar.val}
                  {bar.unit}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => bar.onChange(bar.val - 1)}
                  className="grid size-7 place-items-center rounded-full border bg-secondary/60"
                >
                  <Minus className="size-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={bar.max}
                  value={bar.val}
                  onChange={(e) => bar.onChange(Number(e.target.value))}
                  style={{ background: bar.bg }}
                  className={cn(
                    "h-3 flex-1 cursor-pointer appearance-none rounded-full border",
                  )}
                />
                <button
                  type="button"
                  onClick={() => bar.onChange(bar.val + 1)}
                  className="grid size-7 place-items-center rounded-full border bg-secondary/60"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Código HEX */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-muted-foreground">Código HEX</label>
          <Input
            value={hexInput}
            onChange={(e) => {
              const next = e.target.value.toUpperCase();
              setHexInput(next);
              const parsed = hexToHsv(next);
              if (parsed) {
                setHue(parsed.h);
                setSat(parsed.s);
                setVal(parsed.v);
              }
            }}
            placeholder="#7C3AED"
            maxLength={7}
            className="font-mono uppercase"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" onClick={onClose} className="rounded-full">
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => {
              onConfirm(hexToHsv(hexInput) ? currentHex : value);
              onClose();
            }}
            className="rounded-full bg-dream"
          >
            <Check className="mr-1.5 size-4" />
            Establecer
          </Button>
        </div>
      </div>
    </div>
  );
}
