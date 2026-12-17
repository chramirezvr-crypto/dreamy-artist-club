import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Camera,
  Check,
  Coins,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  Instagram,
  LogOut,
  Pencil,
  Plus,
  Settings,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TotemIcon, UserAvatar } from "@/components/dreamy/brand";
import { AvatarLightbox } from "@/components/dreamy/avatar-lightbox";
import { useTags } from "@/lib/branding";
import { useMe } from "@/lib/session";
import { STATUS_LABEL, formatDate } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

type ProfileTab = "posts" | "liked" | "saved" | "challenges" | "totems";

type PostSquareItem = {
  id: string;
  title?: string | null;
  caption?: string | null;
  image_url?: string | null;
  media_url?: string | null;
  likes_count?: number | null;
};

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
  const { data: allTags } = useTags();

  const [bio, setBio] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [socials, setSocials] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ProfileTab>("posts");

  const fileRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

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

  const { data: myTagIds } = useQuery({
    queryKey: ["my-tags", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("profile_tags")
        .select("tag_id")
        .eq("user_id", uid!);
      return new Set((data ?? []).map((r) => r.tag_id));
    },
  });

  const { data: uploadedPosts = [] } = useQuery({
    queryKey: ["profile-uploaded-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_posts")
        .select("*")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      if (error) return [] as PostSquareItem[];
      return (data ?? []) as PostSquareItem[];
    },
  });

  const { data: likedPosts = [] } = useQuery({
    queryKey: ["profile-liked-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data: likes, error: likeErr } = await supabase
        .from("moore_likes")
        .select("post_id")
        .eq("user_id", uid!);
      if (likeErr || !likes?.length) return [] as PostSquareItem[];
      const ids = likes.map((l) => l.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: savedPosts = [] } = useQuery({
    queryKey: ["profile-saved-posts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data: saved, error: saveErr } = await supabase
        .from("moore_saved_posts")
        .select("post_id")
        .eq("user_id", uid!);
      if (saveErr || !saved?.length) return [] as PostSquareItem[];
      const ids = saved.map((s) => s.post_id).filter(Boolean);
      const { data: posts, error: postErr } = await supabase
        .from("moore_posts")
        .select("*")
        .in("id", ids)
        .order("created_at", { ascending: false });
      if (postErr) return [] as PostSquareItem[];
      return (posts ?? []) as PostSquareItem[];
    },
  });

  const { data: friendsCount = 0 } = useQuery({
    queryKey: ["profile-friends-count", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .or(`user_id.eq.${uid},friend_id.eq.${uid}`)
        .eq("status", "accepted");
      if (error) return 0;
      return count ?? 0;
    },
  });

  const totalReactions = useMemo(() => {
    return uploadedPosts.reduce((acc, p) => acc + (Number(p.likes_count) || 0), 0);
  }, [uploadedPosts]);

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
      setEditorOpen(false);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => toast.error("No se pudo guardar"),
  });

  const toggleTag = useMutation({
    mutationFn: async (tagId: string) => {
      if (!uid) return;
      const { error } = myTagIds?.has(tagId)
        ? await supabase.from("profile_tags").delete().eq("user_id", uid).eq("tag_id", tagId)
        : await supabase.from("profile_tags").insert({ user_id: uid, tag_id: tagId });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-tags", uid] }),
    onError: () => toast.error("No se pudo actualizar tus tags"),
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

  async function uploadBanner(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Elige una imagen para el banner");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("La imagen debe pesar menos de 8 MB");
      return;
    }
    setUploadingBanner(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${uid}/banner-${Date.now()}.${ext}`;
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
        .update({ banner_url: data.signedUrl })
        .eq("id", uid!);
      if (e3) throw e3;
      toast.success("Banner actualizado");
      qc.invalidateQueries({ queryKey: ["me"] });
    } catch {
      toast.error("No se pudo subir el banner");
    } finally {
      setUploadingBanner(false);
      if (bannerRef.current) bannerRef.current.value = "";
    }
  }

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;

  const savedSocials = (me.profile.socials as Record<string, string> | null) ?? {};
  const bannerUrl = (me.profile as Record<string, unknown>).banner_url as string | null | undefined;
  const enabledTags = (allTags ?? []).filter((t) => myTagIds?.has(t.id));
  const squareItems =
    activeTab === "posts" ? uploadedPosts : activeTab === "liked" ? likedPosts : savedPosts;

  return (
    <div className="space-y-4">
      {/* Tarjeta principal con banner difuminado fundido */}
      <section className="relative overflow-hidden rounded-3xl border bg-card/70 backdrop-blur">
        <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-primary/35 via-secondary/70 to-card sm:h-44">
          {bannerUrl && (
            <img
              src={bannerUrl}
              alt="Banner de perfil"
              className="h-full w-full scale-105 object-cover blur-[1.5px]"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-card/55 to-card" />

          <input
            ref={bannerRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && uploadBanner(e.target.files[0])}
          />
          <button
            type="button"
            disabled={uploadingBanner}
            onClick={() => bannerRef.current?.click()}
            className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-background/75 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur transition-transform active:scale-95"
            data-no-swipe="true"
          >
            <ImageIcon className="size-3.5" />
            {uploadingBanner ? "Subiendo…" : "Banner"}
          </button>

          {/* Dos íconos circulares apilados: Lápiz (Editor de perfil) arriba de Tuerca (Ajustes) */}
          <div className="absolute right-3 top-3 z-10 flex flex-col gap-2" data-no-swipe="true">
            <button
              type="button"
              onClick={() => setEditorOpen(true)}
              aria-label="Editor de perfil"
              className="grid size-10 place-items-center rounded-full border bg-background/85 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-background"
            >
              <Pencil className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ to: "/ajustes" })}
              aria-label="Ajustes de la app"
              className="grid size-10 place-items-center rounded-full border bg-background/85 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-background"
            >
              <Settings className="size-4" />
            </button>
          </div>
        </div>

        <div className="relative z-10 -mt-10 space-y-4 px-5 pb-6">
          <div className="flex items-end justify-between gap-3">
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
                  className="size-20 border-4 border-card text-3xl shadow-md"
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

            <Badge variant="secondary">{me.isAdmin ? "Admin" : "Miembro"}</Badge>
          </div>

          {uploading && <p className="text-xs text-muted-foreground">Subiendo foto…</p>}

          <div>
            <h1 className="truncate text-2xl font-bold">
              {me.profile.display_name || `@${me.profile.username}`}
            </h1>
            {me.profile.display_name && (
              <p className="truncate text-sm text-muted-foreground">@{me.profile.username}</p>
            )}
          </div>

          {/* Contadores: Amigos, Dreamy totems (en burbuja compacta) y Reacciones */}
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <div className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/65 px-3 py-1.5">
              <Users className="size-3.5 text-muted-foreground" />
              <span className="font-bold">{friendsCount}</span>
              <span className="text-muted-foreground">Amigos</span>
            </div>

            <div
              className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/65 px-3 py-1.5"
              data-testid="totem-balance"
            >
              <TotemIcon className="size-4" />
              <span className="font-bold">{me.profile.totems}</span>
              <span className="text-muted-foreground">Totems</span>
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/65 px-3 py-1.5">
              <Heart className="size-3.5 text-rose-400" />
              <span className="font-bold">{totalReactions}</span>
              <span className="text-muted-foreground">Reacciones</span>
            </div>
          </div>

          {/* Descripción debajo de los contadores */}
          {me.profile.bio && (
            <p className="whitespace-pre-line text-sm text-muted-foreground">{me.profile.bio}</p>
          )}

          {/* Redes sociales en su formato actual */}
          {SOCIALS.some((x) => savedSocials[x.key]) && (
            <div className="flex flex-wrap gap-2">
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

          {/* Título Tags y solo los tags activados */}
          <div className="space-y-2 pt-1">
            <p className="text-sm font-medium">Tags</p>
            {enabledTags.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {enabledTags.map((t) => (
                  <span
                    key={t.id}
                    className="rounded-full border border-transparent bg-dream px-3 py-1 text-xs text-primary-foreground"
                  >
                    #{t.name}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">No tienes tags activados todavía.</p>
            )}
          </div>
        </div>
      </section>

      {/* Burbuja de contenido con 5 íconos */}
      <section className="space-y-4 rounded-3xl border bg-card/70 p-4 backdrop-blur sm:p-6">
        <div
          className="grid grid-cols-5 gap-1 rounded-2xl bg-secondary/60 p-1.5"
          data-no-swipe="true"
        >
          <button
            type="button"
            aria-label="Publicaciones subidas"
            onClick={() => setActiveTab("posts")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "posts"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ImageIcon className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Publicaciones con me gusta"
            onClick={() => setActiveTab("liked")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "liked"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Heart className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Publicaciones guardadas"
            onClick={() => setActiveTab("saved")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "saved"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Bookmark className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Mis retos"
            onClick={() => setActiveTab("challenges")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "challenges"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Trophy className="size-4" />
          </button>

          <button
            type="button"
            aria-label="Historial de Dreamy totems"
            onClick={() => setActiveTab("totems")}
            className={cn(
              "flex items-center justify-center rounded-xl py-2 transition-colors",
              activeTab === "totems"
                ? "bg-background text-primary shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <History className="size-4" />
          </button>
        </div>

        {/* Primeros 3 íconos: cuadrícula cuadrada igual al Moore */}
        {(activeTab === "posts" || activeTab === "liked" || activeTab === "saved") && (
          <div>
            {squareItems.length ? (
              <div className="grid grid-cols-3 gap-1.5">
                {squareItems.map((item) => {
                  const src = item.image_url || item.media_url;
                  return (
                    <div
                      key={item.id}
                      className="aspect-square overflow-hidden rounded-xl bg-secondary/50"
                    >
                      {src ? (
                        <img
                          src={src}
                          alt={item.title || item.caption || "Publicación"}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                          {item.title || item.caption || "Publicación"}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {activeTab === "posts"
                  ? "Aún no has subido publicaciones."
                  : activeTab === "liked"
                    ? "Aún no has dado like a publicaciones."
                    : "Aún no tienes publicaciones guardadas."}
              </p>
            )}
          </div>
        )}

        {/* 4to ícono: Mis retos en lista vertical */}
        {activeTab === "challenges" && (
          <div>
            <h2 className="text-lg font-semibold">Mis retos</h2>
            {mine?.length ? (
              <ul className="mt-3 divide-y">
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
          </div>
        )}

        {/* 5to ícono: Historial de totems en lista vertical */}
        {activeTab === "totems" && (
          <div>
            <h2 className="text-lg font-semibold">Historial de totems</h2>
            {logs?.length ? (
              <ul className="mt-3 divide-y">
                {logs.map((l) => (
                  <li
                    key={l.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.reason}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(l.created_at)}
                      </p>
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
              <p className="mt-3 text-sm text-muted-foreground">
                Aún no tienes movimientos.
              </p>
            )}
          </div>
        )}

        <div className="pt-2">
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
        </div>
      </section>

      {/* Modal: Editor de perfil */}
      <Dialog open={editorOpen} onOpenChange={(o) => !o && setEditorOpen(false)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4" /> Editor de perfil
            </DialogTitle>
          </DialogHeader>

          <form
            className="space-y-4"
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
                <div
                  key={x.key}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2"
                >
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

            {allTags?.length ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Mis tags</p>
                <p className="text-xs text-muted-foreground">Toca los que te representan.</p>
                <div className="flex flex-wrap gap-2">
                  {allTags.map((t) => {
                    const on = myTagIds?.has(t.id);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={on}
                        disabled={toggleTag.isPending}
                        onClick={() => toggleTag.mutate(t.id)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors",
                          on
                            ? "border-transparent bg-dream text-primary-foreground"
                            : "bg-secondary/50 text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {on ? <Check className="size-3" /> : <Plus className="size-3" />}
                        #{t.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditorOpen(false)}
                className="rounded-full"
              >
                <X className="mr-1 size-4" /> Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending} className="rounded-full bg-dream">
                {save.isPending ? "Guardando…" : "Guardar perfil"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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
