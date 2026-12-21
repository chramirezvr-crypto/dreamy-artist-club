import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileCheck2,
  FolderKanban,
  HelpCircle,
  Maximize2,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { TotemIcon, Totems, UserAvatar } from "@/components/dreamy/brand";
import { BrandingAdmin } from "@/components/dreamy/branding-admin";
import { useMe } from "@/lib/session";
import {
  ACTIVITY_TYPES,
  STATUS_LABEL,
  TYPE_LABEL,
  formatDate,
  type Activity,
  type ActivityType,
  type ParticipationStatus,
  type Profile,
} from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export type ActivityRepository = {
  id: string;
  label: string;
};

type ActivityEditable = Activity & {
  external_url?: string | null;
  image_url?: string | null;
  repositories?: ActivityRepository[] | null;
};

const MIN_HD_SIDE = 1080;
const REPO_STORAGE_PREFIX = "dreamy_activity_repos_";

export function readStoredRepositories(activityId: string): ActivityRepository[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`${REPO_STORAGE_PREFIX}${activityId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeStoredRepositories(activityId: string, repos: ActivityRepository[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${REPO_STORAGE_PREFIX}${activityId}`, JSON.stringify(repos));
  } catch {
    // Ignorar errores de cuota
  }
}

async function resizeImageToMinHD(file: File): Promise<{ blob: Blob; ext: string; mime: string }> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecciona una imagen válida.");
  }

  const bitmap = await createImageBitmap(file);
  const { width, height } = bitmap;
  const maxSide = Math.max(width, height);

  let targetWidth = width;
  let targetHeight = height;

  if (maxSide < MIN_HD_SIDE) {
    const scale = MIN_HD_SIDE / maxSide;
    targetWidth = Math.round(width * scale);
    targetHeight = Math.round(height * scale);
  } else if (maxSide > 1920) {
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
    throw new Error("No se pudo redimensionar la imagen.");
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const usePng = file.type === "image/png";
  const mime = usePng ? "image/png" : "image/jpeg";
  const ext = usePng ? "png" : "jpg";

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, mime, usePng ? undefined : 0.88);
  });
  if (!blob) throw new Error("No se pudo exportar la imagen.");

  return { blob, ext, mime };
}

function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProto);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("El enlace debe usar http:// o https://");
  }
  return parsed.toString();
}

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Administración — Dreamy & Artist" },
      { name: "description", content: "Panel de administración de la comunidad." },
      { property: "og:title", content: "Administración — Dreamy & Artist" },
      { property: "og:description", content: "Panel de administración de la comunidad." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object" && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return "Algo salió mal";
}

function AdminPage() {
  const { data: me, isLoading } = useMe();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!me?.isAdmin)
    return (
      <p className="rounded-2xl border p-10 text-center text-muted-foreground">
        Esta sección es solo para administradores.
      </p>
    );

  return (
    <div>
      <div className="relative flex items-center justify-between gap-2">
        <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Administración</h1>

        <div className="relative">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Opciones de Administración"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <MoreVertical className="size-5" />
          </Button>

          {menuOpen && (
            <div className="absolute right-0 z-30 mt-1.5 w-44 rounded-2xl border bg-card p-1.5 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setHelpOpen((prev) => !prev);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-secondary"
              >
                <HelpCircle className="size-4 text-muted-foreground" />
                Ayuda
              </button>
            </div>
          )}
        </div>
      </div>

      {helpOpen && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-2xl border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          <p>
            Gestiona retos, repositorios, participaciones, solicitudes, miembros, baneos e identidad de la comunidad.
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
          >
            Cerrar
          </button>
        </div>
      )}

      <Tabs defaultValue="activities" className="mt-4">
        <TabsList className="flex w-full flex-nowrap justify-start overflow-x-auto pb-1 no-scrollbar">
          <TabsTrigger value="activities" className="shrink-0 whitespace-nowrap">
            Retos
          </TabsTrigger>
          <TabsTrigger value="requests" className="shrink-0 whitespace-nowrap">
            Solicitudes
          </TabsTrigger>
          <TabsTrigger value="members" className="shrink-0 whitespace-nowrap">
            Miembros
          </TabsTrigger>
          <TabsTrigger value="bans" className="shrink-0 whitespace-nowrap">
            Banneos
          </TabsTrigger>
          <TabsTrigger value="brand" className="shrink-0 whitespace-nowrap">
            Identidad
          </TabsTrigger>
        </TabsList>
        <TabsContent value="activities">
          <ActivitiesAdmin />
        </TabsContent>
        <TabsContent value="requests">
          <RequestsAdmin />
        </TabsContent>
        <TabsContent value="members">
          <MembersAdmin myId={me.profile.id} banned={false} />
        </TabsContent>
        <TabsContent value="bans">
          <MembersAdmin myId={me.profile.id} banned />
        </TabsContent>
        <TabsContent value="brand">
          <BrandingAdmin />
        </TabsContent>
      </Tabs>
    </div>
  );
}

const card = "rounded-2xl border bg-card/70 p-4 backdrop-blur";

type RequestRow = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  instagram_handle?: string | null;
  membership_status?: string | null;
};

function RequestsAdmin() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<"approved" | "rejected">("approved");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["admin-requests", subTab],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, instagram_handle, membership_status")
        .eq("membership_status", subTab)
        .order("username", { ascending: true });
      if (error) throw error;
      return (data ?? []) as RequestRow[];
    },
  });

  const purgeUser = useMutation({
    mutationFn: async (targetUserId: string) => {
      const { error: fnErr } = await supabase.functions.invoke("delete-user-completely", {
        body: { targetUserId },
      });
      if (fnErr) {
        const { error: rpcErr } = await supabase.rpc("admin_purge_user_data", {
          target_user_id: targetUserId,
        });
        if (rpcErr) throw rpcErr;
      }
    },
    onSuccess: () => {
      toast.success("Cuenta y datos eliminados por completo. Ya puede volver a registrarse.");
      setConfirmDeleteId(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setSubTab("approved");
            setConfirmDeleteId(null);
          }}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors",
            subTab === "approved"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          <CheckCircle2 className="size-3.5" />
          Aceptadas
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab("rejected");
            setConfirmDeleteId(null);
          }}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors",
            subTab === "rejected"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          <XCircle className="size-3.5" />
          Rechazadas
        </button>
      </div>

      <p className="text-xs text-muted-foreground">
        Si un usuario eliminó su cuenta durante la espera o no puede entrar, elimina aquí su cuenta y sus registros para que pueda ingresar sus datos de nuevo.
      </p>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando solicitudes…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
          No hay solicitudes {subTab === "approved" ? "aceptadas" : "rechazadas"}.
        </p>
      ) : (
        <div className="space-y-3">
          {rows.map((u) => {
            const label = u.display_name?.trim() || u.username;
            const confirming = confirmDeleteId === u.id;

            return (
              <div
                key={u.id}
                className={`${card} flex flex-wrap items-center justify-between gap-3`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar url={u.avatar_url} name={label} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{label}</p>
                      <Badge variant="secondary">
                        {subTab === "approved" ? "Aceptada" : "Rechazada"}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      @{u.username}
                      {u.instagram_handle ? ` · IG: @${u.instagram_handle}` : ""}
                    </p>
                  </div>
                </div>

                {!confirming ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => setConfirmDeleteId(u.id)}
                    className="rounded-full"
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    Eliminar cuenta
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={purgeUser.isPending}
                      onClick={() => purgeUser.mutate(u.id)}
                      className="rounded-full"
                    >
                      {purgeUser.isPending ? "Eliminando…" : "Confirmar borrado"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

type RetosSubTab = "active" | "expired" | "participations";

function ActivitiesAdmin() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<RetosSubTab>("active");
  const [editing, setEditing] = useState<ActivityEditable | "new" | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ActivityEditable | null>(null);

  const { data: activities = [] } = useQuery({
    queryKey: ["admin-activities"],
    queryFn: async () => {
      const rows = ((await supabase.from("activities").select("*").order("deadline")).data ??
        []) as ActivityEditable[];
      return rows.map((a) => ({
        ...a,
        repositories:
          Array.isArray(a.repositories) && a.repositories.length > 0
            ? a.repositories
            : readStoredRepositories(a.id),
      }));
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("activities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Reto eliminado");
      setPendingDelete(null);
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const nowMs = Date.now();
  const activeActivities = activities.filter((a) => new Date(a.deadline).getTime() >= nowMs);
  const expiredActivities = activities.filter((a) => new Date(a.deadline).getTime() < nowMs);
  const listToShow = subTab === "active" ? activeActivities : expiredActivities;

  return (
    <div className="space-y-4">
      <div className="flex w-full flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        <Button
          type="button"
          onClick={() => setEditing("new")}
          className="shrink-0 whitespace-nowrap rounded-full bg-dream px-4"
        >
          <Plus className="size-4" /> Nuevo
        </Button>

        <button
          type="button"
          onClick={() => setSubTab("active")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "active"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Activos ({activeActivities.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab("expired")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "expired"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Caducados ({expiredActivities.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab("participations")}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-semibold transition-colors",
            subTab === "participations"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border/70 bg-secondary/40 text-muted-foreground hover:text-foreground",
          )}
        >
          Participaciones
        </button>
      </div>

      {subTab === "participations" ? (
        <ParticipationsAdmin />
      ) : (
        <div className="space-y-3">
          {listToShow.length === 0 ? (
            <p className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
              {subTab === "active"
                ? "No hay retos activos en este momento."
                : "No hay retos caducados."}
            </p>
          ) : (
            listToShow.map((a) => {
              const repoCount = a.repositories?.length ?? 0;
              return (
                <div
                  key={a.id}
                  className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{a.title}</p>
                      {a.external_url && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          Enlace
                        </Badge>
                      )}
                      {a.image_url && (
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          Imagen HD
                        </Badge>
                      )}
                      {repoCount > 0 && (
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          {repoCount} repositorios
                        </Badge>
                      )}
                      {subTab === "expired" && (
                        <Badge variant="outline" className="shrink-0 text-[10px] text-muted-foreground">
                          Caducado
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {TYPE_LABEL[a.type]} · {formatDate(a.deadline)} · <TotemIcon /> {a.reward}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Editar"
                      onClick={() => setEditing(a)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Eliminar"
                      onClick={() => setPendingDelete(a)}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[86dvh] w-[calc(100vw-1.5rem)] max-w-md overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Nuevo reto" : "Editar reto"}</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <ActivityForm
              activity={editing === "new" ? null : editing}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-sm rounded-3xl">
          <DialogHeader>
            <DialogTitle>Eliminar reto</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            ¿Eliminar “{pendingDelete?.title}”? Esta acción no se puede deshacer.
          </p>
          <div className="mt-2 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setPendingDelete(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={del.isPending}
              onClick={() => pendingDelete && del.mutate(pendingDelete.id)}
            >
              {del.isPending ? "Eliminando…" : "Eliminar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActivityForm({
  activity,
  onDone,
}: {
  activity: ActivityEditable | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(activity?.title ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [type, setType] = useState<ActivityType>(activity?.type ?? "daily");
  const [deadline, setDeadline] = useState(
    activity
      ? toLocalInput(activity.deadline)
      : toLocalInput(new Date(Date.now() + 86400000).toISOString()),
  );
  const [reward, setReward] = useState(String(activity?.reward ?? 10));
  const [externalUrl, setExternalUrl] = useState(activity?.external_url ?? "");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(activity?.image_url ?? null);
  const [uploadingImg, setUploadingImg] = useState(false);

  const initialRepos = activity
    ? Array.isArray(activity.repositories) && activity.repositories.length > 0
      ? activity.repositories
      : readStoredRepositories(activity.id)
    : [];
  const [repositories, setRepositories] = useState<ActivityRepository[]>(initialRepos);
  const [repoName, setRepoName] = useState("");
  const [batchPrefix, setBatchPrefix] = useState("Día");
  const [batchCount, setBatchCount] = useState("30");

  function addSingleRepo() {
    const clean = repoName.trim();
    if (!clean) return;
    const id = `${clean.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;
    setRepositories((prev) => [...prev, { id, label: clean }]);
    setRepoName("");
  }

  function generateBatchRepos() {
    const total = Math.max(1, Math.min(100, Number(batchCount) || 0));
    const prefix = batchPrefix.trim() || "Día";
    const generated: ActivityRepository[] = Array.from({ length: total }, (_, idx) => {
      const n = idx + 1;
      return { id: `${prefix.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${n}`, label: `${prefix} ${n}` };
    });
    setRepositories(generated);
    toast.success(`Se generaron ${generated.length} repositorios.`);
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("El título es obligatorio");
      const cleanExternalUrl = externalUrl.trim() ? normalizeExternalUrl(externalUrl) : null;

      let finalImageUrl = imageUrl;
      if (imageFile) {
        setUploadingImg(true);
        try {
          const hd = await resizeImageToMinHD(imageFile);
          const path = `activities/${Date.now()}.${hd.ext}`;
          const { error: upErr } = await supabase.storage
            .from("branding")
            .upload(path, hd.blob, { contentType: hd.mime, upsert: false });
          if (upErr) throw upErr;
          const { data: pub } = supabase.storage.from("branding").getPublicUrl(path);
          finalImageUrl = pub.publicUrl;
        } finally {
          setUploadingImg(false);
        }
      }

      const baseRow = {
        title: title.trim(),
        description: description.trim(),
        type,
        deadline: new Date(deadline).toISOString(),
        reward: Number(reward) || 0,
        external_url: cleanExternalUrl,
        image_url: finalImageUrl,
      };

      let savedId = activity?.id ?? null;

      const { data: upserted, error } = activity
        ? await supabase
            .from("activities")
            .update({ ...baseRow, repositories })
            .eq("id", activity.id)
            .select("id")
            .maybeSingle()
        : await supabase
            .from("activities")
            .insert({ ...baseRow, repositories })
            .select("id")
            .maybeSingle();

      if (error && /repositories/i.test(error.message)) {
        const { data: fallbackData, error: fallbackErr } = activity
          ? await supabase
              .from("activities")
              .update(baseRow)
              .eq("id", activity.id)
              .select("id")
              .maybeSingle()
          : await supabase.from("activities").insert(baseRow).select("id").maybeSingle();
        if (fallbackErr) throw fallbackErr;
        savedId = fallbackData?.id ?? savedId;
      } else if (error) {
        throw error;
      } else {
        savedId = upserted?.id ?? savedId;
      }

      if (savedId) {
        writeStoredRepositories(savedId, repositories);
      }
    },
    onSuccess: () => {
      toast.success("Reto guardado");
      qc.invalidateQueries();
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="t">Título</Label>
        <Input id="t" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="d">Descripción</Label>
        <Textarea id="d" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Tipo</Label>
          <Select value={type} onValueChange={(v) => setType(v as ActivityType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {TYPE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="r">Recompensa (totems)</Label>
          <Input id="r" type="number" value={reward} onChange={(e) => setReward(e.target.value)} />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="dl">Fecha límite</Label>
        <Input
          id="dl"
          type="datetime-local"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="ext-url">Importar enlace (opcional)</Label>
        <Input
          id="ext-url"
          type="url"
          value={externalUrl}
          onChange={(e) => setExternalUrl(e.target.value)}
          placeholder="https://tu-calendario.netlify.app"
        />
        <p className="text-[11px] text-muted-foreground">
          Si incluyes un enlace, los usuarios lo verán en pantalla completa dentro de la app.
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="act-img">Insertar imagen (opcional, mínimo HD)</Label>
        <Input
          id="act-img"
          type="file"
          accept="image/*"
          onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
        />
        {imageUrl && !imageFile && (
          <div className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs">
            <span className="truncate text-muted-foreground">Imagen actual guardada</span>
            <button
              type="button"
              onClick={() => setImageUrl(null)}
              className="text-destructive hover:underline"
            >
              Quitar
            </button>
          </div>
        )}
      </div>

      {/* Repositorios opcionales para entregas múltiples (ej. 30 lunas pose diaria) */}
      <div className="space-y-3 rounded-2xl border bg-background/60 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="size-4 text-primary" />
            <Label className="text-sm font-semibold">Repositorios (opcional)</Label>
          </div>
          {repositories.length > 0 && (
            <button
              type="button"
              onClick={() => setRepositories([])}
              className="text-xs text-destructive hover:underline"
            >
              Limpiar ({repositories.length})
            </button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Útil para retos por día o por pose. Si agregas repositorios, al entregar se abrirá la tira para elegir cuál entregar.
        </p>

        <div className="flex gap-2">
          <Input
            value={repoName}
            onChange={(e) => setRepoName(e.target.value)}
            placeholder="Ej. Pose 1 / Día 1"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addSingleRepo();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={addSingleRepo} className="shrink-0">
            Agregar
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Input
            value={batchPrefix}
            onChange={(e) => setBatchPrefix(e.target.value)}
            placeholder="Prefijo (Día)"
            className="h-9 text-xs"
          />
          <Input
            type="number"
            min={1}
            max={100}
            value={batchCount}
            onChange={(e) => setBatchCount(e.target.value)}
            className="h-9 w-20 text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={generateBatchRepos}
            className="shrink-0 rounded-full text-xs"
          >
            Generar lote
          </Button>
        </div>

        {repositories.length > 0 && (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
            {repositories.map((r, i) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded-xl border bg-card/80 px-3 py-1.5 text-xs"
              >
                <span className="truncate">
                  {i + 1}. {r.label}
                </span>
                <button
                  type="button"
                  aria-label={`Quitar ${r.label}`}
                  onClick={() => setRepositories((prev) => prev.filter((item) => item.id !== r.id))}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Button
        type="submit"
        disabled={save.isPending || uploadingImg}
        className="w-full rounded-full bg-dream"
      >
        {uploadingImg ? "Optimizando a HD…" : save.isPending ? "Guardando…" : "Guardar"}
      </Button>
    </form>
  );
}

type MemberSubFilter = "confirmed" | "submitted";

type AdminParticipationItem = {
  id: string;
  status: string;
  rewarded?: boolean | null;
  created_at?: string | null;
  submission_url?: string | null;
  activity_id: string;
  activities?: {
    id?: string;
    title?: string | null;
    reward?: number | null;
    deadline?: string | null;
  } | null;
  profiles?: {
    username?: string | null;
    avatar_url?: string | null;
  } | null;
};

type ReviewStatusOption = {
  key: "confirmed" | "attended" | "completed" | "absent";
  label: string;
  rpcStatus: ParticipationStatus;
};

const REVIEW_STATUS_OPTIONS: ReviewStatusOption[] = [
  { key: "confirmed", label: "Confirmado", rpcStatus: "confirmed" as ParticipationStatus },
  { key: "attended", label: "Asistió", rpcStatus: "submitted" as ParticipationStatus },
  { key: "completed", label: "Completo", rpcStatus: "completed" as ParticipationStatus },
  { key: "absent", label: "Ausente", rpcStatus: "confirmed" as ParticipationStatus },
];

function formatStatusLabel(status: string): string {
  if (status === "confirmed") return "Confirmado";
  if (status === "submitted") return "Asistió";
  if (status === "completed") return "Completo";
  if (status === "absent") return "Ausente";
  return status in STATUS_LABEL ? STATUS_LABEL[status as keyof typeof STATUS_LABEL] : status;
}

function hasUploadedFile(p: AdminParticipationItem): boolean {
  return Boolean(p.submission_url && p.submission_url.trim().length > 0);
}

function isDeliveredStatus(p: AdminParticipationItem): boolean {
  return (
    hasUploadedFile(p) ||
    ["submitted", "pending_review", "in_review", "delivered", "completed"].includes(p.status)
  );
}

function ParticipationsAdmin() {
  const qc = useQueryClient();

  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
  const [subFilterByActivity, setSubFilterByActivity] = useState<Record<string, MemberSubFilter>>({});
  const [selectedParticipationId, setSelectedParticipationId] = useState<string | null>(null);
  const [selectedStatusKey, setSelectedStatusKey] = useState<string | null>(null);
  const [fullscreenUrl, setFullscreenUrl] = useState<string | null>(null);

  const historyStackRef = useRef<Array<"review" | "fullscreen">>([]);
  const ignoringPopRef = useRef(false);

  const closeLayerLocal = useCallback((layer: "review" | "fullscreen") => {
    if (layer === "fullscreen") setFullscreenUrl(null);
    if (layer === "review") setSelectedParticipationId(null);
  }, []);

  const openLayer = useCallback((layer: "review" | "fullscreen") => {
    const stack = historyStackRef.current;
    if (stack[stack.length - 1] !== layer) {
      stack.push(layer);
      if (typeof window !== "undefined") {
        window.history.pushState({ dreamyAdminLayer: layer }, "");
      }
    }
  }, []);

  const closeLayer = useCallback(
    (layer: "review" | "fullscreen") => {
      closeLayerLocal(layer);
      const stack = historyStackRef.current;
      const idx = stack.lastIndexOf(layer);
      if (idx !== -1) {
        stack.splice(idx, 1);
        if (typeof window !== "undefined" && window.history.state?.dreamyAdminLayer) {
          ignoringPopRef.current = true;
          window.history.back();
        }
      }
    },
    [closeLayerLocal],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      if (ignoringPopRef.current) {
        ignoringPopRef.current = false;
        return;
      }
      const top = historyStackRef.current.pop();
      if (top) closeLayerLocal(top);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [closeLayerLocal]);

  const { data: activities = [] } = useQuery({
    queryKey: ["admin-activities-for-parts"],
    queryFn: async () =>
      (
        await supabase
          .from("activities")
          .select("id, title, reward, deadline")
          .order("deadline", { ascending: true })
      ).data ?? [],
  });

  const { data: participations = [], isLoading } = useQuery({
    queryKey: ["admin-parts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("participations")
        .select("*, activities(id, title, reward, deadline), profiles(username, avatar_url)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AdminParticipationItem[];
    },
  });

  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: ParticipationStatus }) => {
      const { error } = await supabase.rpc("admin_set_participation", {
        _participation_id: v.id,
        _status: v.status,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estado actualizado");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  function openParticipationModal(p: AdminParticipationItem) {
    setSelectedParticipationId(p.id);
    setSelectedStatusKey(p.status);
    openLayer("review");
  }

  function toggleActivityExpand(activityId: string, preferredSub?: MemberSubFilter) {
    setExpandedActivityId((prev) => {
      const shouldCollapse = prev === activityId && !preferredSub;
      setSelectedParticipationId(null);
      if (shouldCollapse) return null;

      if (preferredSub) {
        setSubFilterByActivity((s) => ({ ...s, [activityId]: preferredSub }));
      } else if (!subFilterByActivity[activityId]) {
        setSubFilterByActivity((s) => ({ ...s, [activityId]: "confirmed" }));
      }
      return activityId;
    });
  }

  function handleDownload(url: string, username: string) {
    const cleanName = username.replace(/[^a-zA-Z0-9_-]/g, "_") || "entrega";
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cleanName}-reto`;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const groupedActivities = activities.map((act) => {
    const items = participations.filter((p) => p.activity_id === act.id);
    const confirmedItems = items.filter((p) => p.status === "confirmed");
    const submittedItems = items.filter((p) => isDeliveredStatus(p));
    return {
      activity: act,
      confirmedItems,
      submittedItems,
    };
  });

  const selectedItem = participations.find((p) => p.id === selectedParticipationId) ?? null;

  if (isLoading) return <p className="text-muted-foreground">Cargando participaciones…</p>;
  if (!groupedActivities.length) return <p className="text-muted-foreground">Aún no hay retos registrados.</p>;

  const reviewPortal =
    selectedItem && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => closeLayer("review")}
            className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border bg-card text-card-foreground shadow-2xl"
            >
              <div className="flex shrink-0 items-start justify-between gap-3 border-b bg-card/95 px-4 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-base font-bold">
                      @{selectedItem.profiles?.username ?? "miembro"}
                    </p>
                    {hasUploadedFile(selectedItem) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                        <FileCheck2 className="size-3" />
                        Archivo
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {selectedItem.activities?.title ?? "Reto"} · <TotemIcon />{" "}
                    {selectedItem.activities?.reward ?? 0}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Cerrar ventana"
                  onClick={() => closeLayer("review")}
                  className="shrink-0 rounded-full"
                >
                  <X className="size-5" />
                </Button>
              </div>

              <div className="flex-1 overflow-y-auto bg-background/60 p-3">
                {selectedItem.submission_url ? (
                  <div className="relative overflow-hidden rounded-2xl border bg-black/40">
                    <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Agrandar imagen"
                        onClick={() => {
                          setFullscreenUrl(selectedItem.submission_url!);
                          openLayer("fullscreen");
                        }}
                        className="grid size-10 place-items-center rounded-full border border-white/15 bg-black/65 text-white shadow-md backdrop-blur transition-colors hover:bg-black/85"
                      >
                        <Maximize2 className="size-4" />
                      </button>

                      <button
                        type="button"
                        aria-label="Descargar imagen"
                        onClick={() =>
                          handleDownload(
                            selectedItem.submission_url!,
                            selectedItem.profiles?.username ?? "entrega",
                          )
                        }
                        className="grid size-10 place-items-center rounded-full bg-dream text-white shadow-md transition-opacity hover:opacity-90"
                      >
                        <Download className="size-4" />
                      </button>
                    </div>

                    <img
                      src={selectedItem.submission_url}
                      alt={`Entrega de @${selectedItem.profiles?.username ?? "miembro"}`}
                      className="mx-auto max-h-[45dvh] w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed text-xs text-muted-foreground">
                    Este miembro aún no ha subido archivo.
                  </div>
                )}
              </div>

              <div className="shrink-0 space-y-3 border-t bg-secondary/35 px-4 py-4">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {selectedItem.created_at
                      ? `Fecha y hora: ${formatDate(selectedItem.created_at)}`
                      : "Sin fecha registrada"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {REVIEW_STATUS_OPTIONS.map((opt) => {
                    const isActive = (selectedStatusKey ?? selectedItem.status) === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={setStatus.isPending}
                        onClick={() => {
                          setSelectedStatusKey(opt.key);
                          setStatus.mutate({ id: selectedItem.id, status: opt.rpcStatus });
                        }}
                        className={cn(
                          "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                          isActive
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card/80 text-foreground hover:bg-secondary",
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  const fullscreenPortal =
    fullscreenUrl && typeof document !== "undefined"
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => closeLayer("fullscreen")}
            className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/95 p-3"
          >
            <button
              type="button"
              aria-label="Salir de pantalla completa"
              onClick={() => closeLayer("fullscreen")}
              className="absolute right-4 top-4 z-10 grid size-11 place-items-center rounded-full border border-white/20 bg-black/70 text-white hover:bg-black"
            >
              <X className="size-5" />
            </button>
            <img
              src={fullscreenUrl}
              alt="Entrega en pantalla completa"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] max-w-full object-contain"
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Marcar como “Completo” suma la recompensa del reto automáticamente (una sola vez).
      </p>

      {reviewPortal}

      <div className="space-y-3">
        {groupedActivities.map(({ activity, confirmedItems, submittedItems }) => {
          const isExpanded = expandedActivityId === activity.id;
          const activeSub: MemberSubFilter = subFilterByActivity[activity.id] ?? "confirmed";
          const membersToShow = activeSub === "confirmed" ? confirmedItems : submittedItems;

          return (
            <div key={activity.id} className="rounded-3xl border bg-card/70 p-4 backdrop-blur">
              <div className="rounded-2xl border bg-secondary/50 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-base font-bold sm:text-lg">{activity.title}</p>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <TotemIcon /> {activity.reward}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Límite: {formatDate(activity.deadline)}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <div className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar">
                  <span
                    aria-label="Miembros"
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary/70 text-foreground"
                  >
                    <Users className="size-4" />
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      if (isExpanded && activeSub === "confirmed") {
                        setExpandedActivityId(null);
                        setSelectedParticipationId(null);
                      } else {
                        setExpandedActivityId(activity.id);
                        setSubFilterByActivity((s) => ({ ...s, [activity.id]: "confirmed" }));
                        setSelectedParticipationId(null);
                      }
                    }}
                    className={cn(
                      "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      isExpanded && activeSub === "confirmed"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card/60 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Confirmados ({confirmedItems.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isExpanded && activeSub === "submitted") {
                        setExpandedActivityId(null);
                        setSelectedParticipationId(null);
                      } else {
                        setExpandedActivityId(activity.id);
                        setSubFilterByActivity((s) => ({ ...s, [activity.id]: "submitted" }));
                        setSelectedParticipationId(null);
                      }
                    }}
                    className={cn(
                      "shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      isExpanded && activeSub === "submitted"
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card/60 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Entregados ({submittedItems.length})
                  </button>
                </div>

                <button
                  type="button"
                  aria-label={
                    isExpanded ? `Plegar ${activity.title}` : `Desplegar ${activity.title}`
                  }
                  onClick={() => toggleActivityExpand(activity.id)}
                  className="grid size-9 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
                >
                  <ChevronDown
                    className={cn(
                      "size-5 text-muted-foreground transition-transform duration-200",
                      isExpanded && "rotate-180 text-foreground",
                    )}
                  />
                </button>
              </div>

              {isExpanded && (
                <div className="mt-3 space-y-2 border-t pt-3">
                  {membersToShow.length === 0 ? (
                    <p className="py-3 text-center text-xs text-muted-foreground">
                      {activeSub === "confirmed"
                        ? "No hay miembros confirmados en este reto."
                        : "Aún no hay entregas subidas en este reto."}
                    </p>
                  ) : (
                    membersToShow.map((p) => {
                      const isPicked = selectedParticipationId === p.id;
                      const fileReady = hasUploadedFile(p);

                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openParticipationModal(p)}
                          className={cn(
                            "flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
                            isPicked
                              ? "border-primary bg-primary/15"
                              : "bg-card/50 hover:bg-secondary/60",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              url={p.profiles?.avatar_url}
                              name={p.profiles?.username ?? "usuario"}
                              className="size-8 shrink-0 text-xs"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-sm font-medium">
                                  @{p.profiles?.username ?? "miembro"}
                                </p>
                                {fileReady && (
                                  <span
                                    title="Archivo subido"
                                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400"
                                  >
                                    <FileCheck2 className="size-3" />
                                    Archivo
                                  </span>
                                )}
                              </div>
                              {p.created_at && (
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {formatDate(p.created_at)}
                                </p>
                              )}
                            </div>
                          </div>

                          <Badge variant="secondary" className="shrink-0">
                            {formatStatusLabel(p.status)}
                          </Badge>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {fullscreenPortal}
    </div>
  );
}

function MembersAdmin({ myId, banned }: { myId: string; banned: boolean }) {
  const qc = useQueryClient();
  const [target, setTarget] = useState<Profile | null>(null);
  const [banTarget, setBanTarget] = useState<Profile | null>(null);
  const [banReason, setBanReason] = useState("");
  const ban = useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("admin_ban_user", {
        _user_id: v.id,
        _reason: v.reason,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Miembro baneado");
      setBanTarget(null);
      setBanReason("");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const unban = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_unban_user", { _user_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Miembro readmitido");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const { data } = useQuery({
    queryKey: ["admin-members"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("*").order("totems", { ascending: false }),
        supabase.from("user_roles").select("user_id, role").eq("role", "admin"),
      ]);
      const admins = new Set((roles ?? []).map((r) => r.user_id));
      return (profiles ?? []).map((p) => ({ ...p, isAdmin: admins.has(p.id) }));
    },
  });
  const toggleAdmin = useMutation({
    mutationFn: async (v: { id: string; makeAdmin: boolean }) => {
      const { error } = await supabase.rpc("admin_set_role", {
        _user_id: v.id,
        _make_admin: v.makeAdmin,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast.error(errMsg(e)),
  });

  const list = (data ?? []).filter((p) => p.is_banned === banned);
  return (
    <div className="space-y-3">
      {list.length === 0 && (
        <p className="rounded-2xl border p-8 text-center text-muted-foreground">
          {banned ? "No hay miembros baneados." : "No hay miembros activos."}
        </p>
      )}
      {list.map((p) => (
        <div
          key={p.id}
          className={`${card} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex`}
        >
          <UserAvatar url={p.avatar_url} name={p.username} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">@{p.username}</p>
            <Badge variant="secondary">{p.isAdmin ? "Admin" : banned ? "Baneado" : "Miembro"}</Badge>
            {p.instagram_handle ? (
              <a
                href={`https://instagram.com/${p.instagram_handle}`}
                target="_blank"
                rel="noreferrer"
                className="ml-2 text-sm text-primary underline-offset-2 hover:underline"
              >
                IG: @{p.instagram_handle}
              </a>
            ) : (
              <span className="ml-2 text-sm text-destructive">Sin Instagram</span>
            )}
            {banned && (
              <p className="mt-1 text-sm text-muted-foreground">
                Motivo: {p.ban_reason} · {p.banned_at ? formatDate(p.banned_at) : ""}
              </p>
            )}
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-2">
            <Totems value={p.totems} />
            {banned ? (
              <Button
                size="sm"
                variant="outline"
                disabled={unban.isPending}
                onClick={() => unban.mutate(p.id)}
              >
                Readmitir
              </Button>
            ) : (
              p.id !== myId &&
              !p.isAdmin && (
                <Button size="sm" variant="destructive" onClick={() => setBanTarget(p)}>
                  Banear miembro
                </Button>
              )
            )}
            <Button size="sm" variant="outline" onClick={() => setTarget(p)}>
              Ajustar totems
            </Button>
            {p.id !== myId && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => toggleAdmin.mutate({ id: p.id, makeAdmin: !p.isAdmin })}
              >
                {p.isAdmin ? "Quitar admin" : "Hacer admin"}
              </Button>
            )}
          </div>
        </div>
      ))}
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Ajustar totems de @{target?.username}</DialogTitle>
          </DialogHeader>
          {target && <AdjustForm userId={target.id} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={banTarget !== null} onOpenChange={(o) => !o && setBanTarget(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Banear a @{banTarget?.username}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ban-reason">Motivo</Label>
              <Textarea
                id="ban-reason"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Ej. Rompió las reglas de la comunidad"
              />
            </div>
            <Button
              variant="destructive"
              className="w-full"
              disabled={ban.isPending || !banReason.trim()}
              onClick={() => banTarget && ban.mutate({ id: banTarget.id, reason: banReason })}
            >
              Confirmar baneo
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AdjustForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState("10");
  const [reason, setReason] = useState("");
  const adjust = useMutation({
    mutationFn: async (sign: 1 | -1) => {
      const n = Math.abs(Math.trunc(Number(amount)));
      if (!n) throw new Error("Indica una cantidad válida");
      const { error } = await supabase.rpc("admin_adjust_totems", {
        _user_id: userId,
        _amount: n * sign,
        _reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Saldo actualizado");
      qc.invalidateQueries();
      onDone();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="amt">Cantidad</Label>
        <Input
          id="amt"
          type="number"
          min={1}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="rsn">Motivo</Label>
        <Input
          id="rsn"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ej. Ganó el concurso de ilustración"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={adjust.isPending} onClick={() => adjust.mutate(1)} className="bg-dream">
          Sumar
        </Button>
        <Button
          disabled={adjust.isPending}
          variant="destructive"
          onClick={() => adjust.mutate(-1)}
        >
          Descontar
        </Button>
      </div>
    </div>
  );
}
