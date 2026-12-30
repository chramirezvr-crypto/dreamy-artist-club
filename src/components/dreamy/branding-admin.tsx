import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ImagePlus, Moon, Palette, Pencil, Plus, Sun, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CoinIcon, OreIcon, TotemIcon } from "@/components/dreamy/brand";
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
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <IdentityCard />
        <TagsCard />
        <div className="lg:col-span-2">
          <ThemesCard />
        </div>
      </div>

      {/* Burbuja separada hasta abajo: colores e imagen de fondo de temas Diurno y Nocturno */}
      <DefaultDayNightBubbleCard />
    </div>
  );
}

function IdentityCard() {
  const qc = useQueryClient();
  const { data: s } = useSettings();
  const { data: community } = useQuery({
    queryKey: ["default-community"],
    queryFn: async () =>
      (
        await supabase
          .from("communities")
          .select("*")
          .eq("slug", "dreamy-artist")
          .maybeSingle()
      ).data,
    staleTime: 60_000,
  });

  // Ores (moneda global)
  const [oreSingular, setOreSingular] = useState("Ore");
  const [orePlural, setOrePlural] = useState("Ores");
  const [oreEmoji, setOreEmoji] = useState("💎");

  // Coins (moneda de la comunidad, antes Tótems)
  const [coinSingular, setCoinSingular] = useState("Tótem");
  const [coinPlural, setCoinPlural] = useState("Tótems");
  const [coinEmoji, setCoinEmoji] = useState("🪬");

  useEffect(() => {
    if (s) {
      const cfg = s as Record<string, any>;
      setOreSingular(cfg.ore_name_singular || "Ore");
      setOrePlural(cfg.ore_name_plural || "Ores");
      setOreEmoji(cfg.ore_emoji || "💎");
    }
  }, [s]);

  useEffect(() => {
    if (community) {
      setCoinSingular(community.coin_name_singular || "Tótem");
      setCoinPlural(community.coin_name_plural || "Tótems");
      setCoinEmoji(community.coin_emoji || "🪬");
    }
  }, [community]);

  const saveSettings = useMutation({
    mutationFn: async (patch: Record<string, any>) => {
      const { error } = await supabase
        .from("app_settings")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Identidad global actualizada");
      qc.invalidateQueries({ queryKey: ["app-settings"] });
    },
    onError: (e) => toast.error(msg(e)),
  });

  const saveCommunityCoin = useMutation({
    mutationFn: async (patch: Record<string, any>) => {
      if (!community?.id) throw new Error("No se encontró la comunidad principal");
      const { error } = await supabase
        .from("communities")
        .update(patch)
        .eq("id", community.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Moneda de la comunidad actualizada");
      qc.invalidateQueries({ queryKey: ["default-community"] });
      qc.invalidateQueries({ queryKey: ["communities"] });
    },
    onError: (e) => toast.error(msg(e)),
  });

  const [busy, setBusy] = useState<string | null>(null);
  async function up(kind: "logo_url" | "ore_image_url" | "coin_image_url", f: File) {
    setBusy(kind);
    try {
      const folder = kind === "logo_url" ? "logo" : kind === "ore_image_url" ? "ore" : "coin";
      const url = await uploadImage("branding", folder, f);
      if (kind === "coin_image_url") {
        saveCommunityCoin.mutate({ coin_image_url: url });
      } else {
        saveSettings.mutate({ [kind]: url });
      }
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
          <Button size="sm" variant="ghost" onClick={() => saveSettings.mutate({ logo_url: null })}>
            Quitar
          </Button>
        )}
      </div>

      {/* Moneda GLOBAL: Ores */}
      <div className="space-y-3 border-t pt-4">
        <h2 className="text-lg font-semibold">Ores (moneda global)</h2>
        <div className="flex items-center gap-3 text-4xl">
          <OreIcon />
          <span className="text-sm text-muted-foreground">
            {oreSingular} / {orePlural}
          </span>
        </div>
        <form
          className="grid gap-2 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveSettings.mutate({
              ore_name_singular: oreSingular.trim() || "Ore",
              ore_name_plural: orePlural.trim() || "Ores",
              ore_emoji: oreEmoji.trim() || "💎",
              ore_image_url: null,
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="ore-singular">Singular</Label>
            <Input
              id="ore-singular"
              value={oreSingular}
              onChange={(e) => setOreSingular(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ore-plural">Plural</Label>
            <Input
              id="ore-plural"
              value={orePlural}
              onChange={(e) => setOrePlural(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ore-emoji">Emoji</Label>
            <Input
              id="ore-emoji"
              value={oreEmoji}
              onChange={(e) => setOreEmoji(e.target.value)}
              maxLength={8}
              className="text-center text-xl"
            />
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" variant="outline" size="sm">
              Guardar Ores (usar emoji)
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center gap-3">
          <FilePick
            label="Subir ícono Ore (512×512)"
            busy={busy === "ore_image_url"}
            onFile={(f) => up("ore_image_url", f)}
          />
          {(s as Record<string, any> | null)?.ore_image_url && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => saveSettings.mutate({ ore_image_url: null })}
            >
              Volver al emoji
            </Button>
          )}
        </div>
      </div>

      {/* Moneda LOCAL: Coins (antes Tótems) */}
      <div className="space-y-3 border-t pt-4">
        <h2 className="text-lg font-semibold">
          Moneda de la comunidad ({community?.name || "Dreamy & Artist"})
        </h2>
        <div className="flex items-center gap-3 text-4xl">
          <CoinIcon community={community} />
          <span className="text-sm text-muted-foreground">
            {coinSingular} / {coinPlural}
          </span>
        </div>
        <form
          className="grid gap-2 sm:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveCommunityCoin.mutate({
              coin_name_singular: coinSingular.trim() || "Coin",
              coin_name_plural: coinPlural.trim() || "Coins",
              coin_emoji: coinEmoji.trim() || "🪙",
              coin_image_url: null,
            });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="coin-singular">Singular</Label>
            <Input
              id="coin-singular"
              value={coinSingular}
              onChange={(e) => setCoinSingular(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="coin-plural">Plural</Label>
            <Input
              id="coin-plural"
              value={coinPlural}
              onChange={(e) => setCoinPlural(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="coin-emoji">Emoji</Label>
            <Input
              id="coin-emoji"
              value={coinEmoji}
              onChange={(e) => setCoinEmoji(e.target.value)}
              maxLength={8}
              className="text-center text-xl"
            />
          </div>
          <div className="sm:col-span-3">
            <Button type="submit" variant="outline" size="sm">
              Guardar moneda local (usar emoji)
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center gap-3">
          <FilePick
            label="Subir ícono Coin (512×512)"
            busy={busy === "coin_image_url"}
            onFile={(f) => up("coin_image_url", f)}
          />
          {community?.coin_image_url && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => saveCommunityCoin.mutate({ coin_image_url: null })}
            >
              Volver al emoji
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Ícono clásico de respaldo: <TotemIcon />
        </p>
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

type EditableThemeRow = {
  id: string;
  name: string;
  primary_color: string;
  glow_color: string;
  accent_color: string;
  background_color: string;
  surface_color?: string | null;
  background_url?: string | null;
  supports_variants?: boolean | null;
  day_variant?: Partial<PaletteDraft> | null;
  night_variant?: Partial<PaletteDraft> | null;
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

const DAY_NIGHT_BUBBLE_KEY = "dreamy_day_night_bubble_v1";

type DayNightBubbleConfig = {
  day: PaletteDraft & { background_url: string | null };
  night: PaletteDraft & { background_url: string | null };
};

function readDayNightBubble(): DayNightBubbleConfig {
  const fallback: DayNightBubbleConfig = {
    day: { ...DEFAULT_DAY_PALETTE, background_url: null },
    night: { ...DEFAULT_NIGHT_PALETTE, background_url: null },
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(DAY_NIGHT_BUBBLE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DayNightBubbleConfig>;
    return {
      day: { ...fallback.day, ...(parsed.day ?? {}) },
      night: { ...fallback.night, ...(parsed.night ?? {}) },
    };
  } catch {
    return fallback;
  }
}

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

  // Estado para editar un tema existente
  const [editingTheme, setEditingTheme] = useState<EditableThemeRow | null>(null);
  const [editSupportsVariants, setEditSupportsVariants] = useState(false);
  const [editVariantTab, setEditVariantTab] = useState<"day" | "night">("night");
  const [editShared, setEditShared] = useState<PaletteDraft>({ ...DEFAULT_NIGHT_PALETTE });
  const [editDay, setEditDay] = useState<PaletteDraft>({ ...DEFAULT_DAY_PALETTE });
  const [editNight, setEditNight] = useState<PaletteDraft>({ ...DEFAULT_NIGHT_PALETTE });
  const [editBgUrl, setEditBgUrl] = useState<string | null>(null);
  const [editBgBusy, setEditBgBusy] = useState(false);
  const [editPickerKey, setEditPickerKey] = useState<ThemeColorKey | null>(null);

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

  function openEditTheme(row: EditableThemeRow) {
    const base: PaletteDraft = {
      primary_color: row.primary_color,
      glow_color: row.glow_color,
      accent_color: row.accent_color,
      background_color: row.background_color,
      surface_color: row.surface_color || row.background_color,
    };
    setEditingTheme(row);
    const hasVar = Boolean(row.supports_variants);
    setEditSupportsVariants(hasVar);
    setEditVariantTab("night");
    setEditShared(base);
    setEditDay({ ...DEFAULT_DAY_PALETTE, ...(row.day_variant ?? {}) });
    setEditNight({ ...base, ...(row.night_variant ?? {}) });
    setEditBgUrl(row.background_url ?? null);
  }

  const editActivePalette = !editSupportsVariants
    ? editShared
    : editVariantTab === "day"
      ? editDay
      : editNight;

  const setEditPaletteField = (key: ThemeColorKey, hex: string) => {
    if (!editSupportsVariants) {
      setEditShared((prev) => ({ ...prev, [key]: hex }));
    } else if (editVariantTab === "day") {
      setEditDay((prev) => ({ ...prev, [key]: hex }));
    } else {
      setEditNight((prev) => ({ ...prev, [key]: hex }));
    }
  };

  const updateExisting = useMutation({
    mutationFn: async () => {
      if (!editingTheme) return;
      if (!editingTheme.name.trim()) throw new Error("Ponle nombre al tema");
      const base = editSupportsVariants ? editNight : editShared;
      const payload: Record<string, unknown> = {
        name: editingTheme.name.trim(),
        primary_color: base.primary_color,
        glow_color: base.glow_color,
        accent_color: base.accent_color,
        background_color: base.background_color,
        surface_color: base.surface_color,
        background_url: editBgUrl,
        supports_variants: editSupportsVariants,
        day_variant: editSupportsVariants ? editDay : null,
        night_variant: editSupportsVariants ? editNight : null,
      };
      const { error } = await supabase
        .from("themes")
        .update(payload)
        .eq("id", editingTheme.id);
      if (error && /supports_variants|day_variant|night_variant/i.test(error.message)) {
        const { error: fallbackErr } = await supabase
          .from("themes")
          .update({
            name: editingTheme.name.trim(),
            primary_color: base.primary_color,
            glow_color: base.glow_color,
            accent_color: base.accent_color,
            background_color: base.background_color,
            surface_color: base.surface_color,
            background_url: editBgUrl,
          })
          .eq("id", editingTheme.id);
        if (fallbackErr) throw fallbackErr;
      } else if (error) {
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Tema actualizado");
      setEditingTheme(null);
      qc.invalidateQueries({ queryKey: ["themes"] });
    },
    onError: (e) => toast.error(msg(e)),
  });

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
  const editActiveField = THEME_COLOR_FIELDS.find((item) => item.key === editPickerKey) ?? null;
  const isAnyPickerOpen = activeField !== null || editActiveField !== null;

  return (
    <section className={card}>
      <h2 className="text-lg font-semibold">Temas para los miembros</h2>
      <p className="text-sm text-muted-foreground">
        Crea temas con variante Diurna y Nocturna o sin variante (para ambos), edita los existentes y define los predeterminados.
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
                  ? "border-primary bg-primary text-primary-foreground"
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
                  ? "border-primary bg-primary text-primary-foreground"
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

      {/* Lista de temas existentes con botón Editar y Eliminar */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {themes?.map((t) => {
          const row = t as EditableThemeRow;
          const swatches = [
            row.primary_color,
            row.glow_color,
            row.accent_color,
            row.background_color,
            ...(row.surface_color ? [row.surface_color] : []),
          ];
          return (
            <div
              key={row.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  {swatches.map((c, i) => (
                    <span
                      key={i}
                      className="size-4 rounded-full border"
                      style={{ background: c }}
                    />
                  ))}
                  <span className="text-xs text-muted-foreground">
                    {row.supports_variants ? "· Día/Noche" : "· Ambos"}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Editar tema ${row.name}`}
                  onClick={() => openEditTheme(row)}
                >
                  <Pencil className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Eliminar tema ${row.name}`}
                  onClick={() =>
                    confirm(`¿Eliminar el tema "${row.name}"?`) && del.mutate(row.id)
                  }
                >
                  <Trash2 className="size-4 text-destructive" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal para editar colores, variantes e imagen de fondo de un tema existente */}
      <Dialog
        open={editingTheme !== null}
        onOpenChange={(o) => {
          if (!o && !isAnyPickerOpen) setEditingTheme(null);
        }}
      >
        <DialogContent
          inert={editActiveField !== null}
          onInteractOutside={(e) => {
            if (editActiveField !== null) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (editActiveField !== null) e.preventDefault();
          }}
          className={cn(
            "max-h-[86dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-3xl",
            editActiveField !== null && "pointer-events-none select-none overflow-hidden",
          )}
        >
          <DialogHeader>
            <DialogTitle>Editar tema</DialogTitle>
          </DialogHeader>
          {editingTheme && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                updateExisting.mutate();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="edit-theme-name">Nombre</Label>
                <Input
                  id="edit-theme-name"
                  value={editingTheme.name}
                  onChange={(e) =>
                    setEditingTheme((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                />
              </div>

              <button
                type="button"
                onClick={() => setEditSupportsVariants((prev) => !prev)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold",
                  editSupportsVariants
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-secondary/60",
                )}
              >
                {editSupportsVariants ? "Con variante Diurna / Nocturna" : "Sin variante (Ambos)"}
              </button>

              {editSupportsVariants && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditVariantTab("day")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
                      editVariantTab === "day"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-secondary/40 text-muted-foreground",
                    )}
                  >
                    <Sun className="size-3.5" /> Diurno
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditVariantTab("night")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold",
                      editVariantTab === "night"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-secondary/40 text-muted-foreground",
                    )}
                  >
                    <Moon className="size-3.5" /> Nocturno
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {THEME_COLOR_FIELDS.map(({ key, label }) => {
                  const hex = editActivePalette[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setEditPickerKey(key)}
                      className="flex h-11 items-center gap-2 rounded-xl border bg-background/60 px-2.5 text-left hover:border-primary"
                    >
                      <span
                        className="size-5 shrink-0 rounded-md border border-white/20"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="min-w-0 truncate text-xs">
                        {label} · <span className="font-mono uppercase">{hex}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <FilePick
                  label="Cambiar fondo"
                  busy={editBgBusy}
                  onFile={async (file) => {
                    setEditBgBusy(true);
                    try {
                      const url = await uploadImage("branding", "backgrounds", file);
                      setEditBgUrl(url);
                      toast.success("Fondo actualizado");
                    } catch (e) {
                      toast.error(msg(e));
                    } finally {
                      setEditBgBusy(false);
                    }
                  }}
                />
                {editBgUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditBgUrl(null)}
                  >
                    Quitar imagen
                  </Button>
                )}
              </div>

              <Button type="submit" disabled={updateExisting.isPending} className="w-full bg-dream">
                {updateExisting.isPending ? "Guardando…" : "Guardar cambios"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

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

      <IbisColorPickerModal
        open={editActiveField !== null}
        title={editActiveField ? `Editar ${editActiveField.label}` : "Seleccionar color"}
        value={editActiveField ? editActivePalette[editActiveField.key] : "#e9a3e0"}
        onClose={() => setEditPickerKey(null)}
        onConfirm={(hex) => {
          if (!editActiveField) return;
          setEditPaletteField(editActiveField.key, hex);
        }}
      />
    </section>
  );
}

/** Burbuja separada hasta abajo: modificar colores e imagen de fondo de temas Diurno y Nocturno */
function DefaultDayNightBubbleCard() {
  const [config, setConfig] = useState<DayNightBubbleConfig>(() => readDayNightBubble());
  const [tab, setTab] = useState<"day" | "night">("day");
  const [pickerKey, setPickerKey] = useState<ThemeColorKey | null>(null);
  const [busyBg, setBusyBg] = useState(false);

  const active = config[tab];
  const activeField = THEME_COLOR_FIELDS.find((f) => f.key === pickerKey) ?? null;

  function persist(next: DayNightBubbleConfig) {
    setConfig(next);
    localStorage.setItem(DAY_NIGHT_BUBBLE_KEY, JSON.stringify(next));
    try {
      const raw = localStorage.getItem(ADMIN_THEME_DEFAULTS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      localStorage.setItem(
        ADMIN_THEME_DEFAULTS_KEY,
        JSON.stringify({
          ...parsed,
          defaultDayPalette: next.day,
          defaultNightPalette: next.night,
        }),
      );
    } catch {
      // ignorar
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border bg-card/85 p-5 shadow-lg backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Colores y fondo · Diurno y Nocturno</h2>
          <p className="text-xs text-muted-foreground">
            Burbuja independiente para ajustar los colores base y la imagen de fondo de ambos modos.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab("day")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold",
              tab === "day"
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-secondary/40 text-muted-foreground",
            )}
          >
            <Sun className="size-3.5" /> Diurno
          </button>
          <button
            type="button"
            onClick={() => setTab("night")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold",
              tab === "night"
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-secondary/40 text-muted-foreground",
            )}
          >
            <Moon className="size-3.5" /> Nocturno
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {THEME_COLOR_FIELDS.map(({ key, label }) => {
          const hex = active[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => setPickerKey(key)}
              className="flex h-11 items-center gap-2 rounded-xl border bg-background/60 px-2.5 text-left hover:border-primary"
            >
              <span
                className="size-5 shrink-0 rounded-md border border-white/20"
                style={{ backgroundColor: hex }}
              />
              <span className="min-w-0 truncate text-xs">
                {label} · <span className="font-mono uppercase">{hex}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <FilePick
          label={active.background_url ? "Cambiar fondo" : "Añadir imagen de fondo"}
          busy={busyBg}
          onFile={async (file) => {
            setBusyBg(true);
            try {
              const url = await uploadImage("branding", `mode-${tab}`, file);
              persist({
                ...config,
                [tab]: { ...config[tab], background_url: url },
              });
              toast.success(`Fondo ${tab === "day" ? "diurno" : "nocturno"} actualizado`);
            } catch (e) {
              toast.error(msg(e));
            } finally {
              setBusyBg(false);
            }
          }}
        />
        {active.background_url && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              persist({
                ...config,
                [tab]: { ...config[tab], background_url: null },
              })
            }
          >
            Quitar fondo
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ml-auto rounded-full"
          onClick={async () => {
            persist(config);
            await supabase
              .from("branding_settings")
              .upsert(
                {
                  id: "global",
                  default_day_variant: config.day,
                  default_night_variant: config.night,
                },
                { onConflict: "id" },
              )
              .then(() => toast.success("Configuración Diurno/Nocturno guardada"))
              .catch(() => toast.success("Guardado localmente"));
          }}
        >
          Guardar cambios
        </Button>
      </div>

      <IbisColorPickerModal
        open={activeField !== null}
        title={
          activeField
            ? `${tab === "day" ? "Diurno" : "Nocturno"} · ${activeField.label}`
            : "Seleccionar color"
        }
        value={activeField ? active[activeField.key] : "#111113"}
        onClose={() => setPickerKey(null)}
        onConfirm={(hex) => {
          if (!activeField) return;
          persist({
            ...config,
            [tab]: { ...config[tab], [activeField.key]: hex },
          });
        }}
      />
    </section>
  );
}
