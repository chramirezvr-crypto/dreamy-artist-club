import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  ChevronLeft,
  Download,
  Heart,
  Pencil,
  Plus,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/dreamy/brand";
import { cn } from "@/lib/utils";

export type MoorePostRecord = {
  id: string;
  user_id: string;
  title?: string | null;
  caption?: string | null;
  description?: string | null;
  image_url?: string | null;
  media_url?: string | null;
  board?: string | null;
  category?: string | null;
  likes_count?: number | null;
  created_at: string;
  profiles?: {
    username?: string | null;
    display_name?: string | null;
    avatar_url?: string | null;
  } | null;
};

type MentionOrHashtagCallbacks = {
  onSelectHashtag?: (tag: string) => void;
  onSelectMention?: (handle: string) => void;
};

function getPostImage(post: MoorePostRecord) {
  return post.image_url || post.media_url || "";
}

function getPostBoard(post: MoorePostRecord) {
  return (post.board || post.category || "").trim();
}

function getPostDescription(post: MoorePostRecord) {
  return (post.description ?? post.caption ?? "").trim();
}

function getAuthorLabel(post: MoorePostRecord) {
  const display = post.profiles?.display_name?.trim();
  if (display) return display.replace(/^@+/, "");
  return (post.profiles?.username ?? "Artista").replace(/^@+/, "");
}

export function RichTextWithMentions({
  text,
  onSelectHashtag,
  onSelectMention,
}: { text: string } & MentionOrHashtagCallbacks) {
  if (!text) return null;
  const tokens = text.split(/([#@][A-Za-z0-9_áéíóúÁÉÍÓÚñÑ.-]+)/g);

  return (
    <span className="whitespace-pre-line break-words">
      {tokens.map((part, idx) => {
        if (part.startsWith("#") && part.length > 1) {
          const cleanTag = part.slice(1).toLowerCase();
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectHashtag?.(cleanTag)}
              className="font-semibold text-primary hover:underline"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith("@") && part.length > 1) {
          const cleanHandle = part.slice(1).toLowerCase();
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectMention?.(cleanHandle)}
              className="font-semibold text-emerald-400 hover:underline"
            >
              {part}
            </button>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}

export function MoorePostDetailModal({
  post,
  allPosts = [],
  onClose,
  onSelectPost,
  onSelectHashtag,
  onSelectMention,
}: {
  post: MoorePostRecord | null;
  allPosts?: MoorePostRecord[];
  onClose: () => void;
  onSelectPost: (nextPost: MoorePostRecord) => void;
  onSelectHashtag?: (tag: string) => void;
  onSelectMention?: (handle: string) => void;
}) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const myId = me?.profile.id;

  const [editOpen, setEditOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editBoard, setEditBoard] = useState("");

  useEffect(() => {
    if (!post) return;
    setEditTitle(post.title ?? "");
    setEditDesc(getPostDescription(post));
    setEditBoard(getPostBoard(post));
  }, [post]);

  // Evita que la página de fondo haga scroll mientras está abierta la burbuja
  useEffect(() => {
    if (!post || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [post]);

  const { data: postLikesRows = [] } = useQuery({
    queryKey: ["moore-post-likes-list", post?.id],
    enabled: Boolean(post?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("moore_likes")
        .select("id, user_id")
        .eq("post_id", post!.id);
      if (error) return [] as Array<{ id: string; user_id: string }>;
      return (data ?? []) as Array<{ id: string; user_id: string }>;
    },
  });

  const isLiked = Boolean(myId && postLikesRows.some((r) => r.user_id === myId));
  const likesCount =
    postLikesRows.length > 0 ? postLikesRows.length : Number(post?.likes_count ?? 0);

  const { data: isSaved = false } = useQuery({
    queryKey: ["moore-post-saved", post?.id, myId],
    enabled: Boolean(post?.id && myId),
    queryFn: async () => {
      const { data } = await supabase
        .from("moore_saved_posts")
        .select("id")
        .eq("post_id", post!.id)
        .eq("user_id", myId!)
        .maybeSingle();
      return Boolean(data);
    },
  });

  const toggleLike = useMutation({
    mutationFn: async () => {
      if (!post || !myId) throw new Error("Inicia sesión para reaccionar.");
      if (isLiked) {
        const { error } = await supabase
          .from("moore_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", myId);
        if (error) throw error;
        return false;
      } else {
        const { error } = await supabase.from("moore_likes").insert({
          post_id: post.id,
          user_id: myId,
        });
        if (error) throw error;
        return true;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["moore-post-likes-list", post?.id] });
      qc.invalidateQueries({ queryKey: ["moore-likes"] });
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["profile-liked-posts", myId] });
      qc.invalidateQueries({ queryKey: ["profile-all-moore-likes"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar el me gusta.");
    },
  });

  const toggleSave = useMutation({
    mutationFn: async () => {
      if (!post || !myId) throw new Error("Inicia sesión para guardar.");
      if (isSaved) {
        const { error } = await supabase
          .from("moore_saved_posts")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", myId);
        if (error) throw error;
        return false;
      } else {
        const { error } = await supabase.from("moore_saved_posts").insert({
          post_id: post.id,
          user_id: myId,
        });
        if (error) throw error;
        return true;
      }
    },
    onSuccess: (savedNow) => {
      toast.success(savedNow ? "Guardada en tu perfil" : "Quitada de guardados");
      qc.invalidateQueries({ queryKey: ["moore-post-saved", post?.id, myId] });
      qc.invalidateQueries({ queryKey: ["profile-saved-posts", myId] });
      qc.invalidateQueries({ queryKey: ["profile-saved-ids", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la publicación.");
    },
  });

  const saveEdit = useMutation({
    mutationFn: async () => {
      if (!post || !myId || post.user_id !== myId) {
        throw new Error("Solo el autor puede editar esta publicación.");
      }
      const { error } = await supabase
        .from("moore_posts")
        .update({
          title: editTitle.trim() || null,
          description: editDesc.trim() || null,
          caption: editDesc.trim() || null,
          board: editBoard.trim() || null,
        })
        .eq("id", post.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Publicación actualizada");
      setEditOpen(false);
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["profile-uploaded-posts", myId] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la edición.");
    },
  });

  async function handleDownloadImage() {
    if (!post) return;
    const url = getPostImage(post);
    if (!url) {
      toast.error("Esta publicación no tiene imagen descargable.");
      return;
    }
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = `${(post.title || "obra-moore").toLowerCase().replace(/\s+/g, "-")}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success("Descarga iniciada");
    } catch {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  // Al menos 10 sugerencias relacionadas priorizando mismo tablero/categoría
  const relatedSuggestions = useMemo(() => {
    if (!post) return [] as MoorePostRecord[];
    const currentBoard = getPostBoard(post).toLowerCase();
    const candidates = allPosts.filter((p) => p.id !== post.id);

    const sameBoard = currentBoard
      ? candidates.filter((p) => getPostBoard(p).toLowerCase() === currentBoard)
      : [];
    const others = candidates.filter(
      (p) => !currentBoard || getPostBoard(p).toLowerCase() !== currentBoard,
    );

    const ordered = [...sameBoard, ...others];
    return ordered.slice(0, Math.max(10, Math.min(18, ordered.length)));
  }, [post, allPosts]);

  if (!post) return null;

  const isOwner = Boolean(myId && post.user_id === myId);
  const imageUrl = getPostImage(post);
  const description = getPostDescription(post);
  const boardName = getPostBoard(post);
  const authorName = getAuthorLabel(post);

  const portalContent = (
    <>
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
        onClick={onClose}
      >
        {/* Burbuja grande tipo Tablero de Avisos (casi toda la pantalla, sin cambiar de interfaz) */}
        <div
          className="relative flex h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border bg-card/95 text-foreground shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-5">
            {/* Imagen principal con botón de regresar arriba-izquierda y lápiz arriba-derecha si es el autor */}
            <div className="relative overflow-hidden rounded-2xl border bg-secondary/40">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={post.title || description || "Publicación de Moore"}
                  className="max-h-[60dvh] w-full bg-black/30 object-contain"
                />
              ) : (
                <div className="flex min-h-56 items-center justify-center p-6 text-sm text-muted-foreground">
                  Publicación sin imagen
                </div>
              )}

              {/* Regresar (arriba izquierda, dentro de la imagen) */}
              <button
                type="button"
                aria-label="Regresar"
                onClick={onClose}
                className="absolute left-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
              >
                <ChevronLeft className="size-5" />
              </button>

              {/* Lápiz de edición solo para el autor (arriba derecha, dentro de la imagen) */}
              {isOwner && (
                <button
                  type="button"
                  aria-label="Editar publicación"
                  onClick={() => setEditOpen(true)}
                  className="absolute right-3 top-3 z-10 grid size-10 place-items-center rounded-full bg-background/85 text-foreground shadow-md backdrop-blur transition-transform active:scale-95"
                >
                  <Pencil className="size-4" />
                </button>
              )}
            </div>

            {/* Botones debajo de la imagen: Me gusta, Descargar y Guardar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-secondary/45 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={toggleLike.isPending}
                  onClick={() => toggleLike.mutate()}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                    isLiked
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
                      : "bg-background/70 text-foreground hover:bg-background",
                  )}
                >
                  <Heart className={cn("size-4", isLiked && "fill-current")} />
                  <span>Me gusta</span>
                  <span className="font-bold">{likesCount}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadImage}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-background/70 px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-background"
                >
                  <Download className="size-4" />
                  Descargar
                </button>
              </div>

              <button
                type="button"
                disabled={toggleSave.isPending}
                onClick={() => toggleSave.mutate()}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors",
                  isSaved
                    ? "bg-primary text-primary-foreground"
                    : "bg-dream text-primary-foreground shadow-sm",
                )}
              >
                <Bookmark className={cn("size-4", isSaved && "fill-current")} />
                {isSaved ? "Guardado" : "Guardar"}
              </button>
            </div>

            {/* Autor, título, tablero y descripción con # y @ */}
            <div className="space-y-2.5 rounded-2xl border bg-secondary/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserAvatar
                    url={post.profiles?.avatar_url}
                    name={authorName}
                    className="size-8 shrink-0"
                  />
                  <span className="truncate text-sm font-semibold">{authorName}</span>
                </div>
                {boardName && (
                  <span className="shrink-0 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {boardName}
                  </span>
                )}
              </div>

              {post.title && (
                <h2 className="text-lg font-bold leading-snug text-foreground">{post.title}</h2>
              )}

              {description && (
                <p className="text-sm leading-relaxed text-foreground/90">
                  <RichTextWithMentions
                    text={description}
                    onSelectHashtag={onSelectHashtag}
                    onSelectMention={onSelectMention}
                  />
                </p>
              )}
            </div>

            {/* Sugerencias relacionadas (al menos 10 si existen en el tablero/feed) */}
            <div className="space-y-2.5 pt-1">
              <h3 className="text-sm font-bold text-foreground">
                Más para explorar {boardName ? `en ${boardName}` : ""}
              </h3>

              {relatedSuggestions.length === 0 ? (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No hay más publicaciones sugeridas por ahora.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {relatedSuggestions.map((item) => {
                    const thumb = getPostImage(item);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectPost(item)}
                        className="group relative aspect-[3/4] overflow-hidden rounded-2xl border bg-secondary/50 text-left transition-transform active:scale-95"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={item.title || "Sugerencia de Moore"}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs text-muted-foreground">
                            {item.title || getPostDescription(item) || "Publicación"}
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2">
                          <p className="truncate text-[11px] font-semibold text-white">
                            {item.title || getAuthorLabel(item)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal de edición para el autor */}
      <Dialog open={editOpen} onOpenChange={(o) => !o && setEditOpen(false)}>
        <DialogContent className="z-[80] rounded-3xl border bg-card/95 backdrop-blur">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4" /> Editar publicación
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3.5"
            onSubmit={(e) => {
              e.preventDefault();
              saveEdit.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="edit-moore-title">Título</Label>
              <Input
                id="edit-moore-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Título de la publicación"
                maxLength={100}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-moore-board">Tablero</Label>
              <Input
                id="edit-moore-board"
                value={editBoard}
                onChange={(e) => setEditBoard(e.target.value)}
                placeholder="Ej. Referencias, Currys…"
                maxLength={50}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-moore-desc">Descripción (puedes usar #tags y @menciones)</Label>
              <Textarea
                id="edit-moore-desc"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                rows={4}
                maxLength={400}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditOpen(false)}
                className="rounded-full"
              >
                <X className="mr-1 size-4" /> Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saveEdit.isPending}
                className="rounded-full bg-dream"
              >
                {saveEdit.isPending ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );

  if (typeof document === "undefined") return null;
  return createPortal(portalContent, document.body);
}

export function MooreCreatePostModal({
  open,
  onOpenChange,
  defaultBoard = "",
  members = [],
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultBoard?: string;
  members?: Array<{ username: string; display_name?: string | null }>;
  onCreated?: () => void;
}) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const myId = me?.profile.id;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [board, setBoard] = useState(defaultBoard);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setBoard(defaultBoard);
  }, [defaultBoard]);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function insertSnippet(snippet: string) {
    setDescription((prev) => {
      const needsSpace = prev.length > 0 && !/\s$/.test(prev);
      return `${prev}${needsSpace ? " " : ""}${snippet}`;
    });
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!myId) {
      toast.error("Sesión no disponible.");
      return;
    }
    if (!title.trim() && !description.trim() && !file) {
      toast.error("Agrega un título, descripción o imagen para publicar.");
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl: string | null = null;
      if (file) {
        const ext = (file.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        const path = `moore/${myId}/${Date.now()}.${ext || "jpg"}`;
        const { error: upErr } = await supabase.storage
          .from("chat-media")
          .upload(path, file, { upsert: false, contentType: file.type });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from("chat-media").getPublicUrl(path);
        imageUrl = pub.publicUrl;
      }

      const { error: insErr } = await supabase.from("moore_posts").insert({
        user_id: myId,
        title: title.trim() || null,
        description: description.trim() || null,
        caption: description.trim() || null,
        board: board.trim() || null,
        image_url: imageUrl,
        likes_count: 0,
      });
      if (insErr) throw insErr;

      toast.success("Publicación subida a Moore");
      setTitle("");
      setDescription("");
      setFile(null);
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["moore-posts"] });
      qc.invalidateQueries({ queryKey: ["profile-uploaded-posts", myId] });
      onCreated?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo publicar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onOpenChange(false)}>
      <DialogContent className="max-h-[88vh] overflow-y-auto rounded-3xl border bg-card/95 backdrop-blur">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="size-4" /> Publicar en Moore
          </DialogTitle>
        </DialogHeader>

        <form className="space-y-3.5" onSubmit={handlePublish}>
          <div className="space-y-1.5">
            <Label htmlFor="moore-post-title">Título</Label>
            <Input
              id="moore-post-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Escribe un título para tu publicación"
              maxLength={100}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="moore-post-board">Tablero</Label>
            <Input
              id="moore-post-board"
              value={board}
              onChange={(e) => setBoard(e.target.value)}
              placeholder="Ej. Referencias, Currys, Bocetos…"
              maxLength={50}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="moore-post-desc">Descripción (usa # para tags y @ para menciones)</Label>
            <Textarea
              id="moore-post-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe tu obra y agrega #etiquetas o @usuario…"
              rows={4}
              maxLength={400}
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => insertSnippet("#")}
                className="rounded-full border bg-secondary/70 px-2.5 py-0.5 text-xs font-semibold text-primary hover:bg-secondary"
              >
                + #tag
              </button>
              {members.slice(0, 4).map((m) => (
                <button
                  key={m.username}
                  type="button"
                  onClick={() => insertSnippet(`@${m.username}`)}
                  className="rounded-full border bg-secondary/70 px-2.5 py-0.5 text-xs font-medium text-emerald-400 hover:bg-secondary"
                >
                  @{m.username}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="moore-post-file">Imagen</Label>
            <Input
              id="moore-post-file"
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {preview && (
              <img
                src={preview}
                alt="Vista previa"
                className="mx-auto mt-2 max-h-48 rounded-2xl object-contain"
              />
            )}
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-dream"
          >
            <Send className="mr-1.5 size-4" />
            {submitting ? "Publicando…" : "Publicar"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
