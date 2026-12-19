import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ImagePlus, Moon, Palette, Plus, Sun, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TotemIcon } from "@/components/dreamy/brand";
import { IbisColorPickerModal } from "@/components/dreamy/IbisColorPickerModal";
import { uploadImage, useSettings, useTags, useThemes } from "@/lib/branding";
import {
  ADMIN_THEME_DEFAULTS_KEY,
  type AdminThemeDefaults,
} from "@/lib/theme-engine";
import { cn } from "@/lib/utils";

const card = "rounded-2xl border bg-card/70 p-5 backdrop-blur space-y-4";
const msg = (e: unknown) => (e instanceof Error ? e.message : "Algo salió mal");

function FilePick({
  label,
  onFile,
  busy,
}: {
  label: string;
  onFile: (f: File) => void;
  busy?: boolean;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border bg-secondary/60 px-4 py-2 text-sm transition-colors hover:bg-secondary">
      <ImagePlus className="size-4" /> {busy ? "Subiendo…" : label}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

export function BrandingAdmin() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <IdentityCard />
      <TagsCard />
      <div className="lg:col-span-2">
        <ThemesCard />
      </div>
    </div>
  );
}

function IdentityCard() {
  const qc = useQueryClient();
  const { data: s } = useSettings();
  const [emoji, setEmoji] = useState("🪬");
  useEffect(() => {
    if (s) setEmoji(s.totem_emoji);
  }, [s]);
  const save = useMutation({
    mutationFn: async (patch: {
      logo_url?: string | null;
      totem_emoji?: string;
      totem_image_url?: string | null;
    }) => {
      const { error } = await supabase
        .from("app_settings")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Identidad actualizada");
      qc.invalidateQueries({ queryKey: ["app-settings"] });
    },
    onError: (e) => toast.error(msg(e)),
  });
  const [busy, setBusy] = useState<string | null>(null);
  async function up(kind: "logo_url" | "totem_image_url", f: File) {
    setBusy(kind);
    try {
      save.mutate({
        [kind]: await uploadImage("branding", kind === "logo_url" ? "logo" : "totem", f),
      });
    } catch (e) {
      toast.error(msg(e));
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Logo de la comunidad</h2>
      <div className="flex flex-wrap items-center gap-3">
        {s?.logo_url ? (
          <img
            src={s.logo_url}
            alt="Logo actual"
            className="size-14 rounded-full object-cover"
          />
        ) : (
          <span className="text-sm text-muted-foreground">Usando el logo original</span>
        )}
        <FilePick
          label="Subir logo"
          busy={busy === "logo_url"}
          onFile={(f) => up("logo_url", f)}
        />
        {s?.logo_url && (
          <Button size="sm" variant="ghost" onClick={() => save.mutate({ logo_url: null })}>
            Quitar
          </Button>
        )}
      </div>
      <h2 className="pt-2 text-lg font-semibold">Ícono de los Dreamy totems</h2>
      <div className="flex items-center gap-3 text-4xl">
        <TotemIcon /> <span className="text-sm text-muted-foreground">Así se ve ahora</span>
      </div>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (emoji.trim()) save.mutate({ totem_emoji: emoji.trim(), totem_image_url: null });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="emoji">Emoji</Label>
          <Input
            id="emoji"
            value={emoji}
            onChange={(e) => setEmoji(e.target.value)}
            maxLength={8}
            className="w-24 text-center text-xl"
          />
        </div>
        <Button type="submit" variant="outline">
          Usar emoji
        </Button>
      </form>
      <div className="flex flex-wrap items-center gap-3">
        <FilePick
          label="Subir imagen (512×512)"
          busy={busy === "totem_image_url"}
          onFile={(f) => up("totem_image_url", f)}
        />
        {s?.totem_image_url && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => save.mutate({ totem_image_url: null })}
          >
            Volver al emoji
          </Button>
        )}
      </div>
    </section>
  );
}

function TagsCard() {
  const qc = useQueryClient();
  const { data: tags } = useTags();
  const [name, setName] = useState("");
  const add = useMutation({
    mutationFn: async () => {
      const n = name.trim().replace(/^#/, "").replace(/\s+/g, "");
      if (!n) throw new Error("Escribe un tag");
      const { error } = await supabase.from("tags").insert({ name: n });
      if (error)
        throw new Error(error.code === "23505" ? "Ese tag ya existe" : error.message);
    },
    onSuccess: () => {
      setName("");
      qc.invalidateQueries({ queryKey: ["tags"] });
    },
    onError: (e) => toast.error(msg(e)),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tags").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tags"] }),
    onError: (e) => toast.error(msg(e)),
  });
  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Tags de la comunidad</h2>
      <p className="text-sm text-muted-foreground">
        Los miembros eligen los suyos desde su perfil.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Input
          aria-label="Nuevo tag"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="#Lettering"
          maxLength={30}
        />
        <Button type="submit" disabled={add.isPending} className="bg-dream">
          <Plus className="size-4" /> Agregar
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {tags?.map((t) => (
          <span
            key={t.id}
            className="inline-flex items-center gap-1 rounded-full border bg-secondary/60 py-1 pl-3 pr-1 text-xs"
          >
            #{t.name}
            <button
              type="button"
              aria-label={`Eliminar #${t.name}`}
              onClick={() => confirm(`¿Eliminar #${t.name}?`) && del.mutate(t.id)}
              className="grid size-5 place-items-center rounded-full hover:bg-destructive/20"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
    </section>
  );
}

type ThemeColorKey =
  | "primary_color"
  | "glow_color"
  | "accent_color"
  | "background_color"
  | "surface_color";

type PaletteDraft = {
  primary_color: string;
  glow_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string;
};

const THEME_COLOR_FIELDS: ReadonlyArray<{ key: ThemeColorKey; label: string }> = [
  { key: "primary_color", label: "Principal" },
  { key: "glow_color", label: "Brillo" },
  { key: "accent_color", label: "Acento" },
  { key: "background_color", label: "Fondo" },
  { key: "surface_color", label: "Interfaz" },
];

const DEFAULT_DAY_PALETTE: PaletteDraft = {
  primary_color: "#111113",
  glow_color: "#52525b",
  accent_color: "#3f3f46",
  background_color: "#f7f7f8",
  surface_color: "#ffffff",
};

const DEFAULT_NIGHT_PALETTE: PaletteDraft = {
  primary_color: "#f4f4f5",
  glow_color: "#a1a1aa",
  accent_color: "#71717a",
  background_color: "#0b0b0c",
  surface_color: "#141416",
};

function readDefaultsLocal(): AdminThemeDefaults {
  if (typeof window === "undefined") {
    return {
      defaultChatThemeId: null,
      defaultDayThemeId: "builtin-bw",
      defaultNightThemeId: "builtin-bw",
      aboutText: "",
    };
  }
  try {
    const raw = localStorage.getItem(ADMIN_THEME_DEFAULTS_KEY);
    if (!raw) {
      return {
        defaultChatThemeId: null,
        defaultDayThemeId: "builtin-bw",
        defaultNightThemeId: "builtin-bw",
        aboutText: "",
      };
    }
    const parsed = JSON.parse(raw) as Partial<AdminThemeDefaults>;
    return {
      defaultChatThemeId: parsed.defaultChatThemeId ?? null,
      defaultDayThemeId: parsed.defaultDayThemeId ?? "builtin-bw",
      defaultNightThemeId: parsed.defaultNightThemeId ?? "builtin-bw",
      aboutText: parsed.aboutText ?? "",
    };
  } catch {
    return {
      defaultChatThemeId: null,
      defaultDayThemeId: "builtin-bw",
      defaultNightThemeId: "builtin-bw",
      aboutText: "",
    };
  }
}

function ThemesCard() {
  const qc = useQueryClient();
  const { data: themes } = useThemes();

  const [name, setName] = useState("");
  const [supportsVariants, setSupportsVariants] = useState(true);
  const [editingVariant, setEditingVariant] = useState<"day" | "night">("night");

  const [sharedPalette, setSharedPalette] = useState<PaletteDraft>({ ...DEFAULT_NIGHT_PALETTE });
  const [dayPalette, setDayPalette] = useState<PaletteDraft>({ ...DEFAULT_DAY_PALETTE });
  const [nightPalette, setNightPalette] = useState<PaletteDraft>({ ...DEFAULT_NIGHT_PALETTE });

  const [solidBg, setSolidBg] = useState(false);
  const [bg, setBg] = useState<File | null>(null);
  const [pickerKey, setPickerKey] = useState<ThemeColorKey | null>(null);

  const [defaults, setDefaults] = useState<AdminThemeDefaults>(() => readDefaultsLocal());

  const activePalette = !supportsVariants
    ? sharedPalette
    : editingVariant === "day"
      ? dayPalette
      : nightPalette;

  const setActivePaletteField = (key: ThemeColorKey, hex: string) => {
    if (!supportsVariants) {
      setSharedPalette((prev) => ({ ...prev, [key]: hex }));
    } else if (editingVariant === "day") {
      setDayPalette((prev) => ({ ...prev, [key]: hex }));
    } else {
      setNightPalette((prev) => ({ ...prev, [key]: hex }));
    }
  };

  const add = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("Ponle nombre al tema");
      const background_url =
        !solidBg && bg ? await uploadImage("branding", "backgrounds", bg) : null;

      const base = supportsVariants ? nightPalette : sharedPalette;
      const payload: Record<string, unknown> = {
        name: name.trim(),
        primary_color: base.primary_color,
        glow_color: base.glow_color,
        accent_color: base.accent_color,
        background_color: base.background_color,
        surface_color: base.surface_color,
        background_url,
        supports_variants: supportsVariants,
        day_variant: supportsVariants ? dayPalette : null,
        night_variant: supportsVariants ? nightPalette : null,
      };

      const { error } = await supabase.from("themes").insert(payload);
      if (error && /supports_variants|day_variant|night_variant/i.test(error.message)) {
        const { error: fallbackErr } = await supabase.from("themes").insert({
          name: name.trim(),
          primary_color: base.primary_color,
          glow_color: base.glow_color,
          accent_color: base.accent_color,
          background_color: base.background_color,
          surface_color: base.surface_color,
          background_url,
        });
        if (fallbackErr) throw fallbackErr;
      } else if (error) {
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Tema creado");
      setName("");
      setBg(null);
      setSolidBg(false);
      qc.invalidateQueries({ queryKey: ["themes"] });
    },
    onError: (e) => toast.error(msg(e)),
  });

  const saveDefaults = useMutation({
    mutationFn: async (next: AdminThemeDefaults) => {
      localStorage.setItem(ADMIN_THEME_DEFAULTS_KEY, JSON.stringify(next));
      await supabase
        .from("branding_settings")
        .upsert(
          {
            id: "global",
            default_chat_theme_id: next.defaultChatThemeId,
            default_day_theme_id: next.defaultDayThemeId,
            default_night_theme_id: next.defaultNightThemeId,
          },
          { onConflict: "id" },
        );
    },
    onSuccess: () => toast.success("Temas predeterminados guardados"),
    onError: (e) => toast.error(msg(e)),
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("themes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["themes"] }),
    onError: (e) => toast.error(msg(e)),
  });

  const activeField = THEME_COLOR_FIELDS.find((item) => item.key === pickerKey) ?? null;

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Temas para los miembros</h2>
      <p className="text-sm text-muted-foreground">
        Crea temas con variante Diurna y Nocturna o sin variante (para ambos), y define los predeterminados.
      </p>

      {/* Defaults de la comunidad */}
      <div className="grid gap-3 rounded-2xl border bg-background/60 p-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Predeterminado del chat</Label>
          <Select
            value={defaults.defaultChatThemeId ?? "builtin-bw"}
            onValueChange={(v) => {
              const next = { ...defaults, defaultChatThemeId: v === "builtin-bw" ? null : v };
              setDefaults(next);
              saveDefaults.mutate(next);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="builtin-bw">Blanco y Negro (base)</SelectItem>
              {themes?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Diurno por defecto</Label>
          <Select
            value={defaults.defaultDayThemeId ?? "builtin-bw"}
            onValueChange={(v) => {
              const next = { ...defaults, defaultDayThemeId: v };
              setDefaults(next);
              saveDefaults.mutate(next);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="builtin-bw">Blanco (por defecto)</SelectItem>
              {themes?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">Nocturno por defecto</Label>
          <Select
            value={defaults.defaultNightThemeId ?? "builtin-bw"}
            onValueChange={(v) => {
              const next = { ...defaults, defaultNightThemeId: v };
              setDefaults(next);
              saveDefaults.mutate(next);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="builtin-bw">Negro (por defecto)</SelectItem>
              {themes?.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Formulario de creación */}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="tn">Nombre del tema</Label>
            <Input
              id="tn"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Bosque Encantado"
              maxLength={40}
            />
          </div>

          <button
            type="button"
            onClick={() => setSupportsVariants((prev) => !prev)}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition-colors",
              supportsVariants
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-secondary/60 hover:bg-secondary",
            )}
          >
            {supportsVariants ? "Con variante Diurna / Nocturna" : "Sin variante (ambos modos)"}
          </button>
        </div>

        {supportsVariants && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingVariant("day")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold",
                editingVariant === "day"
                  ? "border-amber-400/80 bg-amber-500/20 text-amber-200"
                  : "bg-secondary/40 text-muted-foreground",
              )}
            >
              <Sun className="size-3.5" /> Versión Diurna
            </button>
            <button
              type="button"
              onClick={() => setEditingVariant("night")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold",
                editingVariant === "night"
                  ? "border-sky-400/80 bg-sky-500/20 text-sky-200"
                  : "bg-secondary/40 text-muted-foreground",
              )}
            >
              <Moon className="size-3.5" /> Versión Nocturna
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {THEME_COLOR_FIELDS.map(({ key, label }) => {
            const hex = activePalette[key];
            return (
              <div key={key} className="space-y-1">
                <Label className="text-xs">{label}</Label>
                <button
                  type="button"
                  onClick={() => setPickerKey(key)}
                  className="flex h-11 w-full items-center gap-2 rounded-xl border bg-background/60 px-2.5 text-left transition-colors hover:border-primary"
                >
                  <span
                    className="size-6 shrink-0 rounded-lg border border-white/20"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="truncate font-mono text-xs uppercase">{hex}</span>
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {!solidBg && (
            <FilePick
              label={bg ? `Fondo: ${bg.name}` : "Imagen de fondo"}
              onFile={(file) => {
                setBg(file);
                setSolidBg(false);
              }}
            />
          )}

          <button
            type="button"
            onClick={() => {
              setSolidBg((prev) => {
                const next = !prev;
                if (next) setBg(null);
                return next;
              });
            }}
            className={cn(
              "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors",
              solidBg
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-secondary/60 hover:bg-secondary",
            )}
          >
            <Palette className="size-4" />
            Fondo sólido
          </button>

          {solidBg && (
            <button
              type="button"
              onClick={() => setPickerKey("background_color")}
              className="inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1.5 text-xs font-mono uppercase"
            >
              <span
                className="size-4 rounded-full border border-white/30"
                style={{ backgroundColor: activePalette.background_color }}
              />
              {activePalette.background_color}
            </button>
          )}

          <Button type="submit" disabled={add.isPending} className="bg-dream">
            <Plus className="size-4" /> {add.isPending ? "Guardando…" : "Crear tema"}
          </Button>
        </div>
      </form>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {themes?.map((t) => {
          const surfaceHex = (t as { surface_color?: string | null }).surface_color;
          const hasVar = Boolean((t as { supports_variants?: boolean }).supports_variants);
          const swatches = [
            t.primary_color,
            t.glow_color,
            t.accent_color,
            t.background_color,
            ...(surfaceHex ? [surfaceHex] : []),
          ];
          return (
            <div
              key={t.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{t.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {swatches.map((c, i) => (
                    <span
                      key={i}
                      className="size-4 rounded-full border"
                      style={{ background: c }}
                    />
                  ))}
                  <span className="text-xs text-muted-foreground">
                    {hasVar ? "· Día/Noche" : "· Ambos"}
                  </span>
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Eliminar tema ${t.name}`}
                onClick={() =>
                  confirm(`¿Eliminar el tema "${t.name}"?`) && del.mutate(t.id)
                }
              >
                <Trash2 className="size-4 text-destructive" />
              </Button>
            </div>
          );
        })}
      </div>

      <IbisColorPickerModal
        open={activeField !== null}
        title={
          activeField
            ? `Color: ${activeField.label}${
                supportsVariants
                  ? editingVariant === "day"
                    ? " (Diurno)"
                    : " (Nocturno)"
                  : ""
              }`
            : "Seleccionar color"
        }
        value={activeField ? activePalette[activeField.key] : "#e9a3e0"}
        onClose={() => setPickerKey(null)}
        onConfirm={(hex) => {
          if (!activeField) return;
          setActivePaletteField(activeField.key, hex);
        }}
      />
    </section>
  );
}
