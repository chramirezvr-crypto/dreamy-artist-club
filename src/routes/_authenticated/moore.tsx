import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Compass,
  FolderPlus,
  Heart,
  Plus,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMe } from "@/lib/session";
import { cn } from "@/lib/utils";

type MooreBoard = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
};

type MoorePost = {
  id: string;
  board_id: string;
  user_id: string;
  image_url: string;
  caption?: string | null;
  created_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
  } | null;
  moore_boards?: {
    name?: string | null;
  } | null;
};

type MooreLike = {
  id: string;
  post_id: string;
  user_id: string;
};

export const Route = createFileRoute("/_authenticated/moore")({
  head: () => ({
    meta: [
      { title: "Moore — Dreamy & Artist" },
      { name: "description", content: "Tablero y feed visual de la comunidad." },
    ],
  }),
  component: MoorePage,
});

const MIN_HD_SIDE = 1080;

async function compressForMoore(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecciona una imagen válida.");
  }

  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;

  // Mantiene al menos 1080p en el lado mayor si la imagen ya es >= 1080p;
  // si supera 1920p, escala suavemente manteniendo al menos 1080p.
  const maxSide = Math.max(width, height);
  let targetWidth = width;
  let targetHeight = height;

  if (maxSide > 1920) {
    const scale = 1920 / maxSide;
    targetWidth = Math.max(MIN_HD_SIDE, Math.round(width * scale));
    targetHeight = Math.max(MIN_HD_SIDE, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("No se pudo procesar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.85);
  });

  if (!blob) {
    throw new Error("No se pudo comprimir la imagen.");
  }

  return { blob, ext, mime };
}

function getAuthorDisplayName(p?: { display_name?: string | null; username?: string | null } | null) {
  const cleanDisplay = p?.display_name?.trim();
  if (cleanDisplay) return cleanDisplay;
  return (p?.username ?? "Artista").replace(/^@+/, "");
}

function MoorePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();

  const [activeBoardId, setActiveBoardId] = useState<string | "all">("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [boardModalOpen, setBoardModalOpen] = useState(false);

  const [newBoardName, setNewBoardName] = useState("");
  const [newBoardDesc, setNewBoardDesc] = useState("");

  const [selectedBoardId, setSelectedBoardId] = useState<string>("");
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const { data: boards = [] } = useQuery({
    queryKey: ["moore-boards"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_boards")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as MooreBoard[];
    },
  });

  useEffect(() => {
    if (boards.length > 0 && !selectedBoardId) {
      setSelectedBoardId(activeBoardId !== "all" ? activeBoardId : boards[0].id);
    }
  }, [boards, activeBoardId, selectedBoardId]);

  const {
    data: posts = [],
    isLoading: loadingPosts,
    refetch: refetchPosts,
  } = useQuery({
    queryKey: ["moore-posts", activeBoardId],
    queryFn: async () => {
      let query = supabase
        .from("moore_posts")
        .select("*, profiles(username, display_name), moore_boards(name)")
        .order("created_at", { ascending: false });

      if (activeBoardId !== "all") {
        query = query.eq("board_id", activeBoardId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as MoorePost[];
    },
  });

  const { data: likes = [] } = useQuery({
    queryKey: ["moore-likes"],
    queryFn: async () => {
      const { data, error } = await supabase.from("moore_likes").select("*");
      if (error) throw error;
      return (data ?? []) as MooreLike[];
    },
  });

  const createBoard = useMutation({
    mutationFn: async () => {
      if (!me?.isAdmin) throw new Error("Solo administradores pueden crear tableros.");
      const cleanName = newBoardName.trim();
      if (!cleanName) throw new Error("Escribe un nombre para el tablero.");
      const slug = `${cleanName
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}-${Date.now().toString().slice(-4)}`;

      const { error } = await supabase.from("moore_boards").insert({
        name: cleanName,
        slug,
        description: newBoardDesc.trim() || null,
        created_by: me.profile.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tablero creado en Moore");
      setNewBoardName("");
      setNewBoardDesc("");
      setBoardModalOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-boards"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo crear el tablero.");
    },
  });

  const publishPost = useMutation({
    mutationFn: async () => {
      if (!me) throw new Error("Sesión no disponible.");
      if (!file) throw new Error("Elige una imagen.");
      const targetBoard = selectedBoardId || (activeBoardId !== "all" ? activeBoardId : boards[0]?.id);
      if (!targetBoard) throw new Error("Selecciona un tablero.");

      const compressed = await compressForMoore(file);
      const path = `${me.profile.id}/${Date.now()}.${compressed.ext}`;

      const { error: upErr } = await supabase.storage
        .from("moore-media")
        .upload(path, compressed.blob, {
          contentType: compressed.mime,
          upsert: false,
        });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from("moore-media").getPublicUrl(path);
      const { error: insErr } = await supabase.from("moore_posts").insert({
        board_id: targetBoard,
        user_id: me.profile.id,
        image_url: pub.publicUrl,
        caption: caption.trim() || null,
      });
      if (insErr) throw insErr;
    },
    onSuccess: () => {
      toast.success("Publicado en Moore (comprimido y optimizado)");
      setFile(null);
      setCaption("");
      setUploadOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["moore-boards"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo publicar.");
    },
  });

  const toggleLike = useMutation({
    mutationFn: async (postId: string) => {
      if (!me) throw new Error("Sesión no disponible.");
      const existing = likes.find((l) => l.post_id === postId && l.user_id === me.profile.id);
      if (existing) {
        const { error } = await supabase.from("moore_likes").delete().eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("moore_likes").insert({
          post_id: postId,
          user_id: me.profile.id,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["moore-likes"] });
    },
    onError: () => toast.error("No se pudo actualizar la reacción."),
  });

  async function handleMainFeedOrRefresh() {
    if (activeBoardId !== "all") {
      setActiveBoardId("all");
    }
    await refetchPosts();
    toast.success("Moore actualizado");
  }

  const myId = me?.profile.id;

  return (
    <div className="space-y-5">
      {/* Barra superior: (+) Subir, (Feed/Refrescar), cápsulas de Tableros y (+ Tablero solo admin) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          aria-label="Subir a Moore"
          onClick={() => {
            setSelectedBoardId(activeBoardId !== "all" ? activeBoardId : boards[0]?.id ?? "");
            setUploadOpen(true);
          }}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow transition-transform active:scale-95"
        >
          <Plus className="size-5" />
        </button>

        <button
          type="button"
          aria-label="Feed principal y actualizar Moore"
          onClick={handleMainFeedOrRefresh}
          className={cn(
            "grid size-10 shrink-0 place-items-center rounded-full border transition-colors",
            activeBoardId === "all"
              ? "border-primary bg-primary/15 text-primary"
              : "bg-card/70 text-foreground hover:bg-secondary",
          )}
        >
          {activeBoardId === "all" ? (
            <RefreshCw className="size-4" />
          ) : (
            <Compass className="size-4" />
          )}
        </button>

        {boards.map((b) => {
          const isActive = activeBoardId === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setActiveBoardId(b.id)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
                isActive
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card/70 text-muted-foreground hover:text-foreground",
              )}
            >
              {b.name}
            </button>
          );
        })}

        {me?.isAdmin && (
          <button
            type="button"
            onClick={() => setBoardModalOpen(true)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-primary/60 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            <FolderPlus className="size-3.5" />
            Nuevo tablero
          </button>
        )}
      </div>

      {/* Feed vertical estilo masonry/Pinterest ordenado de más reciente a más antiguo */}
      {loadingPosts ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Cargando Moore…</p>
      ) : posts.length === 0 ? (
        <div className="rounded-3xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Aún no hay publicaciones aquí. Toca el botón <span className="font-semibold text-foreground">+</span> para compartir una obra o referencia.
        </div>
      ) : (
        <div className="columns-2 gap-3 space-y-3 sm:columns-3">
          {posts.map((post) => {
            const postLikes = likes.filter((l) => l.post_id === post.id);
            const likedByMe = Boolean(myId && postLikes.some((l) => l.user_id === myId));
            const authorLabel = getAuthorDisplayName(post.profiles);

            return (
              <article
                key={post.id}
                className="relative mb-3 break-inside-avoid overflow-hidden rounded-3xl border bg-card/70 shadow-sm"
              >
                <img
                  src={post.image_url}
                  alt={post.caption || `Dibujo de ${authorLabel}`}
                  loading="lazy"
                  className="block h-auto w-full object-cover"
                />

                {/* Esquina superior interior: Nombre del usuario (sin @) */}
                <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                  {authorLabel}
                </div>

                {/* Esquina inferior interior: Reacción / Me gusta */}
                <button
                  type="button"
                  aria-label="Me gusta"
                  onClick={() => toggleLike.mutate(post.id)}
                  className={cn(
                    "absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur-sm transition-transform active:scale-95",
                    likedByMe
                      ? "bg-rose-500 text-white"
                      : "bg-black/65 text-white hover:bg-black/80",
                  )}
                >
                  <Heart className={cn("size-3.5", likedByMe && "fill-current")} />
                  <span>{postLikes.length}</span>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal para subir imagen comprimida a Moore */}
      <Dialog open={uploadOpen} onOpenChange={(o) => !o && setUploadOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publicar en Moore</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              publishPost.mutate();
            }}
          >
            <p className="text-xs text-muted-foreground">
              Se comprime automáticamente conservando calidad HD (mínimo 1080p) para un feed rápido.
            </p>

            <div className="space-y-2">
              <Label>Tablero</Label>
              <select
                value={selectedBoardId}
                onChange={(e) => setSelectedBoardId(e.target.value)}
                className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              >
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-full"
              >
                <Upload className="mr-2 size-4" />
                {file ? "Cambiar imagen" : "Elegir imagen"}
              </Button>
              {file && <span className="truncate text-xs text-muted-foreground">{file.name}</span>}
            </div>

            {previewUrl && (
              <div className="relative overflow-hidden rounded-2xl border bg-secondary/30 p-2">
                <button
                  type="button"
                  aria-label="Quitar imagen"
                  onClick={() => setFile(null)}
                  className="absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-black/70 text-white"
                >
                  <X className="size-4" />
                </button>
                <img
                  src={previewUrl}
                  alt="Vista previa en Moore"
                  className="mx-auto max-h-56 rounded-xl object-contain"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="moore-cap">Nota opcional</Label>
              <Input
                id="moore-cap"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Ej. Dibujo del reto pasado o referencia"
                maxLength={140}
              />
            </div>

            <Button
              type="submit"
              disabled={publishPost.isPending || !file}
              className="w-full rounded-full bg-dream"
            >
              {publishPost.isPending ? "Comprimiendo y subiendo…" : "Publicar en Moore"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal solo para administradores: crear nuevo tablero en Moore */}
      <Dialog open={boardModalOpen} onOpenChange={(o) => !o && setBoardModalOpen(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo tablero en Moore</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createBoard.mutate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="board-name">Nombre del tablero</Label>
              <Input
                id="board-name"
                value={newBoardName}
                onChange={(e) => setNewBoardName(e.target.value)}
                placeholder="Ej. Retos pasados, Bocetos, Referencias"
                maxLength={40}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="board-desc">Descripción corta</Label>
              <Input
                id="board-desc"
                value={newBoardDesc}
                onChange={(e) => setNewBoardDesc(e.target.value)}
                placeholder="Opcional"
                maxLength={120}
              />
            </div>
            <Button type="submit" disabled={createBoard.isPending} className="w-full rounded-full bg-dream">
              Crear tablero
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
