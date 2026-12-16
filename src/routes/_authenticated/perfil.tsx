import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Camera, Globe, Instagram, LogOut, Settings } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TotemIcon, UserAvatar } from "@/components/dreamy/brand";
import { AvatarLightbox } from "@/components/dreamy/avatar-lightbox";
import { useTags } from "@/lib/branding";
import { useMe } from "@/lib/session";
import { STATUS_LABEL, formatDate } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Mi perfil — Dreamy & Artist" },
      { name: "description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:title", content: "Mi perfil — Dreamy & Artist" },
      { property: "og:description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [bio, setBio] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Estado para gesto táctil horizontal estilo WhatsApp / Instagram
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const touchRef = useRef<{
    startX: number;
    startY: number;
    lockedAxis: "x" | "y" | null;
    blocked: boolean;
  }>({
    startX: 0,
    startY: 0,
    lockedAxis: null,
    blocked: false,
  });

  useEffect(() => {
    if (me) {
      setBio(me.profile.bio ?? "");
      setDisplayName(me.profile.display_name ?? "");
      setSocials((me.profile.socials as Record<string, string> | null) ?? {});
    }
  }, [me]);

  const uid = me?.profile.id;
  const { data: logs } = useQuery({
    queryKey: ["logs", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("totem_logs")
        .select("*")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });
  const { data: mine } = useQuery({
    queryKey: ["my-parts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("participations")
        .select("id, status, activities(title, deadline)")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("profiles")
        .update({
          bio: bio.trim() || null,
          display_name: displayName.trim() || null,
          socials: cleanSocials(socials),
        })
        .eq("id", uid!);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Perfil actualizado");
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["community-members"] });
    },
    onError: (err: unknown) => {
      const msg =
        err && typeof err === "object" && "message" in err && typeof err.message === "string"
          ? err.message
          : "No se pudo guardar";
      toast.error(msg);
    },
  });

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await qc.cancelQueries();
      qc.clear();
      await supabase.auth.signOut();
      navigate({ to: "/auth", replace: true });
    } catch {
      setSigningOut(false);
      toast.error("No se pudo cerrar sesión");
    }
  }

  async function uploadAvatar(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("La imagen debe pesar menos de 5 MB");
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${uid}/avatar-${Date.now()}.${ext}`;
      const { error } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data, error: e2 } = await supabase.storage
        .from("avatars")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (e2 || !data) throw e2;
      const { error: e3 } = await supabase
        .from("profiles")
        .update({ avatar_url: data.signedUrl })
        .eq("id", uid!);
      if (e3) throw e3;
      toast.success("Foto actualizada");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo subir la foto");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (previewOpen) {
      touchRef.current.blocked = true;
      return;
    }

    const target = e.target as HTMLElement | null;
    const insideNoSwipe = Boolean(
      target?.closest("[data-no-swipe='true'], .overflow-x-auto, input, textarea, select"),
    );

    const t = e.touches[0];
    touchRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lockedAxis: null,
      blocked: insideNoSwipe,
    };
    setIsSwiping(false);
    setSwipeOffset(0);
  }

  function handleTouchMove(e: React.TouchEvent<HTMLDivElement>) {
    if (touchRef.current.blocked || e.touches.length !== 1) return;

    const t = e.touches[0];
    const dx = t.clientX - touchRef.current.startX;
    const dy = t.clientY - touchRef.current.startY;

    if (!touchRef.current.lockedAxis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.35) {
        touchRef.current.lockedAxis = "x";
        setIsSwiping(true);
      } else {
        touchRef.current.lockedAxis = "y";
        touchRef.current.blocked = true;
        return;
      }
    }

    if (touchRef.current.lockedAxis === "x") {
      const clamped = Math.max(-110, Math.min(110, dx * 0.45));
      setSwipeOffset(clamped);
    }
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLDivElement>) {
    if (touchRef.current.blocked || touchRef.current.lockedAxis !== "x") {
      setIsSwiping(false);
      setSwipeOffset(0);
      return;
    }

    const t = e.changedTouches[0];
    const dx = t.clientX - touchRef.current.startX;

    setIsSwiping(false);
    setSwipeOffset(0);

    // Deslizar a la derecha -> volver a Miembros
    if (dx >= 75) {
      navigate({ to: "/miembros" });
    }
  }

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;
  const savedSocials = (me.profile.socials as Record<string, string> | null) ?? {};

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
        transition: isSwiping ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className="grid gap-6 will-change-transform lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
    >
      <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
        <div className="flex items-center gap-4">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label="Ver foto de perfil en grande"
              className="block rounded-full transition-transform active:scale-95"
            >
              <UserAvatar
                url={me.profile.avatar_url}
                name={me.profile.username}
                className="size-20 text-3xl"
              />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileRef.current?.click();
              }}
              disabled={uploading}
              aria-label="Cambiar foto de perfil"
              className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow"
            >
              <Camera className="size-4" />
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && uploadAvatar(e.target.files[0])}
          />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">
              {me.profile.display_name || `@${me.profile.username}`}
            </h1>
            {me.profile.display_name && (
              <p className="truncate text-sm text-muted-foreground">@{me.profile.username}</p>
            )}
            <Badge variant="secondary" className="mt-1">
              {me.isAdmin ? "Admin" : "Miembro"}
            </Badge>
          </div>
          <Link
            to="/ajustes"
            aria-label="Ajustes de la app"
            className="ml-auto grid size-10 shrink-0 place-items-center rounded-full border bg-secondary/60 text-muted-foreground transition-colors hover:text-foreground"
          >
            <Settings className="size-5" />
          </Link>
        </div>
        {uploading && <p className="mt-2 text-xs text-muted-foreground">Subiendo foto…</p>}
        {me.profile.bio && <p className="mt-4 text-sm text-muted-foreground">{me.profile.bio}</p>}
        {SOCIALS.some((x) => savedSocials[x.key]) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {SOCIALS.filter((x) => savedSocials[x.key]).map((x) => (
              <a
                key={x.key}
                href={socialHref(x.key, savedSocials[x.key] ?? "")}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs transition-colors hover:bg-secondary"
              >
                <x.icon className="size-3.5" /> {x.label}
              </a>
            ))}
          </div>
        )}
        <MyTags uid={me.profile.id} />
        <div className="mt-6 rounded-2xl bg-dream p-5 text-primary-foreground shadow-glow">
          <p className="text-sm font-medium opacity-80">Dreamy totems</p>
          <p className="font-display text-5xl font-bold" data-testid="totem-balance">
            <TotemIcon /> {me.profile.totems}
          </p>
        </div>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="display_name">Nombre de artista</Label>
            <Input
              id="display_name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={50}
              placeholder="Ej. Alix | Ilustradora"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bio">Bio</Label>
            <Textarea
              id="bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={280}
              placeholder="Cuéntanos qué te inspira…"
            />
          </div>
          <div className="space-y-3">
            <p className="text-sm font-medium">Redes sociales</p>
            {SOCIALS.map((x) => (
              <div key={x.key} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                <Label
                  htmlFor={`s-${x.key}`}
                  className="flex w-28 items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <x.icon className="size-4 shrink-0" /> {x.label}
                </Label>
                <Input
                  id={`s-${x.key}`}
                  value={socials[x.key] ?? ""}
                  onChange={(e) => setSocials({ ...socials, [x.key]: e.target.value })}
                  placeholder={x.placeholder}
                  maxLength={200}
                />
              </div>
            ))}
          </div>
          <Button type="submit" disabled={save.isPending} className="rounded-full bg-dream">
            Guardar perfil
          </Button>
        </form>
      </section>

      <div className="space-y-6">
        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <h2 className="text-xl font-semibold">Historial de totems</h2>
          {logs?.length ? (
            <ul className="mt-4 divide-y">
              {logs.map((l) => (
                <li
                  key={l.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{l.reason}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(l.created_at)}</p>
                  </div>
                  <span
                    className={cn(
                      "font-semibold",
                      l.amount > 0 ? "text-accent" : "text-destructive",
                    )}
                  >
                    {l.amount > 0 ? "+" : ""}
                    {l.amount}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Aún no tienes movimientos.</p>
          )}
        </section>

        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <h2 className="text-xl font-semibold">Mis retos</h2>
          {mine?.length ? (
            <ul className="mt-4 divide-y">
              {mine.map((p) => (
                <li
                  key={p.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                >
                  <p className="truncate text-sm">{p.activities?.title}</p>
                  <Badge variant="secondary">{STATUS_LABEL[p.status]}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Todavía no participas en ningún reto.
            </p>
          )}
        </section>

        <section className="space-y-3 rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <Button
            type="button"
            variant="outline"
            disabled={signingOut}
            onClick={handleSignOut}
            className="w-full justify-center gap-2 rounded-full"
          >
            <LogOut className="size-4" />
            {signingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          </Button>
          {/* Aquí podrás añadir más adelante el botón de Eliminar cuenta */}
        </section>
      </div>

      <AvatarLightbox
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        url={me.profile.avatar_url}
        name={me.profile.username}
      />
    </div>
  );
}

function makeGlyph({ text }: { text: string }) {
  return function G({ className }: { className?: string }) {
    return (
      <span className={cn("inline-grid place-items-center text-[10px] font-bold", className)}>
        {text}
      </span>
    );
  };
}

const SOCIALS = [
  {
    key: "instagram",
    label: "Instagram",
    icon: Instagram,
    placeholder: "@usuario",
    base: "https://instagram.com/",
  },
  {
    key: "tiktok",
    label: "TikTok",
    icon: makeGlyph({ text: "TT" }),
    placeholder: "@usuario",
    base: "https://tiktok.com/@",
  },
  {
    key: "x",
    label: "X",
    icon: makeGlyph({ text: "X" }),
    placeholder: "@usuario",
    base: "https://x.com/",
  },
  {
    key: "artstation",
    label: "ArtStation",
    icon: makeGlyph({ text: "AS" }),
    placeholder: "usuario",
    base: "https://artstation.com/",
  },
  {
    key: "behance",
    label: "Behance",
    icon: makeGlyph({ text: "Be" }),
    placeholder: "usuario",
    base: "https://behance.net/",
  },
  {
    key: "web",
    label: "Portafolio",
    icon: Globe,
    placeholder: "https://…",
    base: "https://",
  },
];

function socialHref(key: string, value: string) {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const base = SOCIALS.find((s) => s.key === key)?.base ?? "https://";
  return base + (key === "web" ? v : v.replace(/^@/, ""));
}

function cleanSocials(s: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const { key } of SOCIALS) if (s[key]?.trim()) out[key] = s[key].trim();
  return out;
}

function MyTags({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const { data: tags } = useTags();
  const { data: mine } = useQuery({
    queryKey: ["my-tags", uid],
    queryFn: async () =>
      new Set(
        (
          (await supabase.from("profile_tags").select("tag_id").eq("user_id", uid)).data ?? []
        ).map((r) => r.tag_id),
      ),
  });
  const toggle = useMutation({
    mutationFn: async (id: string) => {
      const { error } = mine?.has(id)
        ? await supabase.from("profile_tags").delete().eq("user_id", uid).eq("tag_id", id)
        : await supabase.from("profile_tags").insert({ user_id: uid, tag_id: id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-tags", uid] }),
    onError: () => toast.error("No se pudo actualizar tus tags"),
  });
  if (!tags?.length) return null;
  return (
    <div className="mt-5">
      <p className="text-sm font-medium">Mis tags</p>
      <p className="text-xs text-muted-foreground">Toca los que te representan.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {tags.map((t) => {
          const on = mine?.has(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate(t.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                on
                  ? "border-transparent bg-dream text-primary-foreground"
                  : "bg-secondary/50 text-muted-foreground hover:text-foreground",
              )}
            >
              #{t.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
