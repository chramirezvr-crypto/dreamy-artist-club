import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ChevronDown,
  Download,
  FileCheck2,
  HelpCircle,
  Maximize2,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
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
  STATUSES,
  STATUS_LABEL,
  TYPE_LABEL,
  formatDate,
  type Activity,
  type ActivityType,
  type ParticipationStatus,
  type Profile,
} from "@/lib/dreamy";
import { cn } from "@/lib/utils";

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

function errMsg(e: unknown) {
  return e instanceof Error ? e.message : "Algo salió mal";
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
          <p>Gestiona retos, participaciones, miembros, baneos e identidad de la comunidad.</p>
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
          <TabsTrigger value="participations" className="shrink-0 whitespace-nowrap">
            Participaciones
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
        <TabsContent value="participations">
          <ParticipationsAdmin />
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

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function ActivitiesAdmin() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Activity | "new" | null>(null);
  const { data } = useQuery({
    queryKey: ["admin-activities"],
    queryFn: async () => (await supabase.from("activities").select("*").order("deadline")).data ?? [],
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("activities").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Reto eliminado");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  return (
    <div className="space-y-3">
      <Button onClick={() => setEditing("new")} className="rounded-full bg-dream">
        <Plus className="size-4" /> Nuevo reto
      </Button>
      {data?.map((a) => (
        <div key={a.id} className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
          <div className="min-w-0">
            <p className="truncate font-semibold">{a.title}</p>
            <p className="text-xs text-muted-foreground">
              {TYPE_LABEL[a.type]} · {formatDate(a.deadline)} · <TotemIcon /> {a.reward}
            </p>
          </div>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditing(a)}>
              <Pencil className="size-4" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Eliminar"
              onClick={() => confirm(`¿Eliminar "${a.title}"?`) && del.mutate(a.id)}
            >
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </div>
        </div>
      ))}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing === "new" ? "Nuevo reto" : "Editar reto"}</DialogTitle>
          </DialogHeader>
          {editing !== null && (
            <ActivityForm activity={editing === "new" ? null : editing} onDone={() => setEditing(null)} />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActivityForm({ activity, onDone }: { activity: Activity | null; onDone: () => void }) {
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

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("El título es obligatorio");
      const row = {
        title: title.trim(),
        description: description.trim(),
        type,
        deadline: new Date(deadline).toISOString(),
        reward: Number(reward) || 0,
      };
      const { error } = activity
        ? await supabase.from("activities").update(row).eq("id", activity.id)
        : await supabase.from("activities").insert(row);
      if (error) throw error;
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
        <Input id="dl" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </div>
      <Button type="submit" disabled={save.isPending} className="w-full rounded-full bg-dream">
        Guardar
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

  // Por defecto plegada (null); al abrir otra actividad se pliega la anterior
  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);
  const [subFilterByActivity, setSubFilterByActivity] = useState<Record<string, MemberSubFilter>>({});
  const [selectedParticipationId, setSelectedParticipationId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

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

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Marcar como “Completado” suma la recompensa del reto automáticamente (una sola vez).
      </p>

      {/* Detalle del miembro seleccionado */}
      {selectedItem && (
        <div className="rounded-3xl border bg-card/90 p-4 shadow-md backdrop-blur sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Entrega seleccionada
                </p>
                {hasUploadedFile(selectedItem) && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                    <FileCheck2 className="size-3.5" />
                    Archivo subido
                  </span>
                )}
              </div>

              <h3 className="mt-1 truncate text-lg font-bold">
                @{selectedItem.profiles?.username ?? "miembro"}
              </h3>
              <p className="mt-0.5 truncate text-sm text-foreground">
                {selectedItem.activities?.title ?? "Reto"}
              </p>
              {selectedItem.created_at && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Fecha: {formatDate(selectedItem.created_at)}
                </p>
              )}
            </div>

            {/* 2 botones en esquina superior: burbuja con ícono en celular, cápsula con texto en PC */}
            <div className="flex shrink-0 items-center gap-2">
              {selectedItem.submission_url && (
                <>
                  <button
                    type="button"
                    aria-label="Ver en grande"
                    onClick={() => setLightboxUrl(selectedItem.submission_url!)}
                    className={cn(
                      "inline-flex items-center justify-center border bg-secondary/80 text-foreground transition-colors hover:bg-secondary",
                      "size-11 rounded-full sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-xs sm:font-medium",
                    )}
                  >
                    <Maximize2 className="size-5 sm:size-4" />
                    <span className="hidden sm:inline">Ver en grande</span>
                  </button>

                  <button
                    type="button"
                    aria-label="Descargar"
                    onClick={() =>
                      handleDownload(
                        selectedItem.submission_url!,
                        selectedItem.profiles?.username ?? "entrega",
                      )
                    }
                    className={cn(
                      "inline-flex items-center justify-center rounded-full bg-dream text-primary-foreground shadow-sm transition-opacity hover:opacity-90",
                      "size-11 sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-xs sm:font-medium",
                    )}
                  >
                    <Download className="size-5 sm:size-4" />
                    <span className="hidden sm:inline">Descargar</span>
                  </button>
                </>
              )}

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Cerrar detalle"
                onClick={() => setSelectedParticipationId(null)}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <span className="text-xs text-muted-foreground">
              Recompensa: <TotemIcon /> {selectedItem.activities?.reward ?? 0}
            </span>
            <Select
              value={selectedItem.status}
              onValueChange={(v) =>
                setStatus.mutate({ id: selectedItem.id, status: v as ParticipationStatus })
              }
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* Bloques divididos por actividad */}
      <div className="space-y-3">
        {groupedActivities.map(({ activity, confirmedItems, submittedItems }) => {
          const isExpanded = expandedActivityId === activity.id;
          const activeSub: MemberSubFilter = subFilterByActivity[activity.id] ?? "confirmed";
          const membersToShow = activeSub === "confirmed" ? confirmedItems : submittedItems;

          return (
            <div key={activity.id} className="rounded-3xl border bg-card/70 p-4 backdrop-blur">
              {/* Rectángulo/burbuja con el nombre de la actividad */}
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

              {/* Fila "Miembros" + 2 opciones (Confirmados / Entregados) + flecha hacia abajo */}
              <div className="mt-3 flex items-center justify-between gap-2 px-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Miembros</span>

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
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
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
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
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
                  aria-label={isExpanded ? `Plegar ${activity.title}` : `Desplegar ${activity.title}`}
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

              {/* Lista plegable de miembros */}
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
                          onClick={() => setSelectedParticipationId(isPicked ? null : p.id)}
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
                            {p.status in STATUS_LABEL
                              ? STATUS_LABEL[p.status as keyof typeof STATUS_LABEL]
                              : p.status}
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

      {/* Visor en grande */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-3xl border bg-card p-3 shadow-2xl"
          >
            <div className="mb-2 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Cerrar vista grande"
                onClick={() => setLightboxUrl(null)}
              >
                <X className="size-5" />
              </Button>
            </div>
            <img
              src={lightboxUrl}
              alt="Vista previa en grande de la entrega"
              className="max-h-[78vh] w-auto max-w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}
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
      const { error } = await supabase.rpc("admin_ban_user", { _user_id: v.id, _reason: v.reason });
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
        <div key={p.id} className={`${card} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex`}>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustar totems de @{target?.username}</DialogTitle>
          </DialogHeader>
          {target && <AdjustForm userId={target.id} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={banTarget !== null} onOpenChange={(o) => !o && setBanTarget(null)}>
        <DialogContent>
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
        <Input id="amt" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} />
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
        <Button disabled={adjust.isPending} variant="destructive" onClick={() => adjust.mutate(-1)}>
          Descontar
        </Button>
      </div>
    </div>
  );
}
