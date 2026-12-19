import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ImagePlus, Palette, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TotemIcon } from "@/components/dreamy/brand";
import { IbisColorPickerModal } from "@/components/dreamy/IbisColorPickerModal";
import { uploadImage, useSettings, useTags, useThemes } from "@/lib/branding";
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

const THEME_COLOR_FIELDS: ReadonlyArray<{ key: ThemeColorKey; label: string }> = [
  { key: "primary_color", label: "Principal" },
  { key: "glow_color", label: "Brillo" },
  { key: "accent_color", label: "Acento" },
  { key: "background_color", label: "Fondo" },
  { key: "surface_color", label: "Interfaz" },
];

function ThemesCard() {
  const qc = useQueryClient();
  const { data: themes } = useThemes();
  const [f, setF] = useState({
    name: "",
    primary_color: "#e9a3e0",
    glow_color: "#a9a6f0",
    accent_color: "#f3c27a",
    background_color: "#1a1530",
    surface_color: "#221d3a",
  });
  const [solidBg, setSolidBg] = useState(false);
  const [bg, setBg] = useState<File | null>(null);
  const [pickerKey, setPickerKey] = useState<ThemeColorKey | null>(null);

  const add = useMutation({
    mutationFn: async () => {
      if (!f.name.trim()) throw new Error("Ponle nombre al tema");
      const background_url =
        !solidBg && bg ? await uploadImage("branding", "backgrounds", bg) : null;
      const { error } = await supabase.from("themes").insert({
        ...f,
        name: f.name.trim(),
        background_url,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tema creado");
      setF((prev) => ({ ...prev, name: "" }));
      setBg(null);
      setSolidBg(false);
      qc.invalidateQueries({ queryKey: ["themes"] });
    },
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
        Propón paletas y fondos; cada miembro elige el suyo en Ajustes ⚙️.
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="tn">Nombre del tema</Label>
          <Input
            id="tn"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
            placeholder="Ej. Bosque Encantado"
            maxLength={40}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {THEME_COLOR_FIELDS.map(({ key, label }) => {
            const hex = f[key];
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
            Fondo solido
          </button>

          {solidBg && (
            <button
              type="button"
              onClick={() => setPickerKey("background_color")}
              className="inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1.5 text-xs font-mono uppercase"
            >
              <span
                className="size-4 rounded-full border border-white/30"
                style={{ backgroundColor: f.background_color }}
              />
              {f.background_color}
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
                  {t.background_url ? (
                    <span className="text-xs text-muted-foreground">+ imagen</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">· sólido</span>
                  )}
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
        title={activeField ? `Color: ${activeField.label}` : "Seleccionar color"}
        value={activeField ? f[activeField.key] : "#e9a3e0"}
        onClose={() => setPickerKey(null)}
        onConfirm={(hex) => {
          if (!activeField) return;
          setF((prev) => ({ ...prev, [activeField.key]: hex }));
        }}
      />
    </section>
  );
}
