import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Minus, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  open: boolean;
  value: string;
  title?: string;
  onClose: () => void;
  onConfirm: (hex: string) => void;
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return `#${clean.toUpperCase()}`;
}

function hexToHsl(hex: string) {
  const norm = normalizeHex(hex) ?? "#1E1B2E";
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h: number, s: number, l: number) {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;
  let r1 = 0, g1 = 0, b1 = 0;
  if (hue < 60) [r1, g1] = [c, x];
  else if (hue < 120) [r1, g1] = [x, c];
  else if (hue < 180) [g1, b1] = [c, x];
  else if (hue < 240) [g1, b1] = [x, c];
  else if (hue < 300) [r1, b1] = [x, c];
  else [r1, b1] = [c, x];
  const hex = (v: number) =>
    Math.round((v + m) * 255).toString(16).padStart(2, "0").toUpperCase();
  return `#${hex(r1)}${hex(g1)}${hex(b1)}`;
}

export function IbisColorPickerModal({
  open,
  value,
  title = "Editar Interfaz",
  onClose,
  onConfirm,
}: Props) {
  const wasOpenRef = useRef(false);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const draggingRingRef = useRef(false);

  const [hue, setHue] = useState(249);
  const [sat, setSat] = useState(41);
  const [light, setLight] = useState(18);
  const [hexText, setHexText] = useState("#1E1B2E");

  // Solo sincroniza al abrir (evita pisar el arrastre en cada render)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const hsl = hexToHsl(value);
      const norm = normalizeHex(value) ?? "#1E1B2E";
      setHue(hsl.h);
      setSat(hsl.s);
      setLight(hsl.l);
      setHexText(norm);
    }
    wasOpenRef.current = open;
  }, [open, value]);

  const currentHex = useMemo(() => hslToHex(hue, sat, light), [hue, sat, light]);

  useEffect(() => {
    if (open) setHexText(currentHex);
  }, [currentHex, open]);

  function applyHueFromPoint(clientX: number, clientY: number) {
    const el = ringRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const angle =
      (Math.atan2(clientY - (rect.top + rect.height / 2), clientX - (rect.left + rect.width / 2)) *
        180) /
        Math.PI +
      90;
    setHue(Math.round(((angle % 360) + 360) % 360));
  }

  if (!open || typeof document === "undefined") return null;

  const rad = ((hue - 90) * Math.PI) / 180;
  const knobX = Math.cos(rad) * 104;
  const knobY = Math.sin(rad) * 104;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[1300] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm touch-none pointer-events-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border bg-card p-5 text-card-foreground shadow-2xl touch-none select-none"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="grid size-9 place-items-center rounded-full hover:bg-secondary"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="my-5 flex items-center justify-center">
          <div
            ref={ringRef}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.setPointerCapture(e.pointerId);
              draggingRingRef.current = true;
              applyHueFromPoint(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!draggingRingRef.current) return;
              e.stopPropagation();
              applyHueFromPoint(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              e.stopPropagation();
              draggingRingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRingRef.current = false;
            }}
            className="relative grid size-60 place-items-center rounded-full touch-none"
            style={{
              background:
                "conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
              WebkitMaskImage:
                "radial-gradient(circle, transparent 0 84px, #000 85px 100%)",
              maskImage:
                "radial-gradient(circle, transparent 0 84px, #000 85px 100%)",
            }}
          >
            <div
              className="pointer-events-none absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow"
              style={{
                left: `calc(50% + ${knobX}px)`,
                top: `calc(50% + ${knobY}px)`,
                backgroundColor: hslToHex(hue, 100, 50),
              }}
            />
          </div>
        </div>

        <div className="space-y-3">
          <Row
            label="Tono"
            valueText={`${hue}°`}
            min={0}
            max={360}
            value={hue}
            onChange={setHue}
            track="linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)"
          />
          <Row
            label="Saturación"
            valueText={`${sat}%`}
            min={0}
            max={100}
            value={sat}
            onChange={setSat}
            track={`linear-gradient(90deg, ${hslToHex(hue, 0, light)}, ${hslToHex(hue, 100, light)})`}
          />
          <Row
            label="Luminosidad"
            valueText={`${light}%`}
            min={0}
            max={100}
            value={light}
            onChange={setLight}
            track={`linear-gradient(90deg, #000000, ${hslToHex(hue, sat, 50)}, #ffffff)`}
          />

          <div className="space-y-1.5">
            <span className="text-xs text-muted-foreground">Código HEX</span>
            <Input
              value={hexText}
              onChange={(e) => {
                const raw = e.target.value;
                setHexText(raw);
                const parsed = normalizeHex(raw);
                if (parsed) {
                  const hsl = hexToHsl(parsed);
                  setHue(hsl.h);
                  setSat(hsl.s);
                  setLight(hsl.l);
                }
              }}
              className="font-mono uppercase"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button type="button" variant="secondary" className="rounded-2xl" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            className="rounded-2xl"
            onClick={() => {
              onConfirm(currentHex);
              onClose();
            }}
          >
            <Check className="mr-1.5 size-4" />
            Establecer
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Row({
  label,
  valueText,
  min,
  max,
  value,
  track,
  onChange,
}: {
  label: string;
  valueText: string;
  min: number;
  max: number;
  value: number;
  track: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-mono">{valueText}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1, min, max))}
          className="grid size-8 place-items-center rounded-full bg-secondary"
        >
          <Minus className="size-3.5" />
        </button>
        <input
          type="range"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ background: track }}
          className="h-2.5 w-full appearance-none rounded-full touch-none"
        />
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1, min, max))}
          className="grid size-8 place-items-center rounded-full bg-secondary"
        >
          <Plus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
