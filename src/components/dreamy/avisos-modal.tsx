import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Check,
  ChevronDown,
  Coins,
  Heart,
  Megaphone,
  Plus,
  Trash2,
  Trophy,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { formatDate } from "@/lib/dreamy";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type AvisosTab = "general" | "notifications" | "requests";

type AnnouncementRow = {
  id: string;
  title: string;
  content: string;
  created_at: string;
  created_by?: string | null;
};

type UnifiedNotification = {
  id: string;
  kind: "like" | "challenge" | "totem" | "friend";
  title: string;
  detail: string;
  created_at: string;
};

type PushDispatchPayload =
  | {
      broadcast: true;
      title: string;
      body: string;
      url?: string;
    }
  | {
      userId: string;
      broadcast?: false;
      title: string;
      body: string;
      url?: string;
    };

async function dispatchPushNotification(payload: PushDispatchPayload): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke("send-push", {
      body: payload,
    });
    if (error) {
      console.warn("No se pudo despachar la notificación push:", error.message);
    }
  } catch (err) {
    console.warn("Error al invocar send-push:", err);
  }
}

export async function notifyFriendRequestPush(params: {
  recipientUserId: string;
  senderName: string;
  accepted?: boolean;
}): Promise<void> {
  const { recipientUserId, senderName, accepted = false } = params;
  await dispatchPushNotification({
    userId: recipientUserId,
    title: accepted ? "Amistad confirmada" : "Nueva solicitud de amistad",
    body: accepted
      ? `${senderName} aceptó tu solicitud de amistad.`
      : `${senderName} te envió una solicitud de amistad.`,
    url: "/miembros",
  });
}

export function AvisosModal({
  open,
  onOpenChange,
  isAdmin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin?: boolean;
}) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const myId = me?.profile.id;

  const [tab, setTab] = useState<AvisosTab>("general");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [expandedIds, setExpandedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !myId) return;
    localStorage.setItem("dreamy_last_seen_aviso", Date.now().toString());
    supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", myId)
      .is("read_at", null)
      .then(() => {
        qc.invalidateQueries({ queryKey: ["unread-notifications-count", myId] });
      });
  }, [open, myId, qc]);

  useEffect(() => {
    if (!open) {
      setExpandedIds([]);
      setCreating(false);
    }
  }, [open]);

  useEffect(() => {
    setExpandedIds([]);
  }, [tab]);

  function toggleExpandedItem(id: string) {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id],
    );
  }

  const { data: announcements = [] } = useQuery({
    queryKey: ["announcements-modal"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("id, title, content, created_at, created_by")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AnnouncementRow[];
    },
  });

  const { data: dbNotifications = [] } = useQuery({
    queryKey: ["user-notifications", myId],
    enabled: open && Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, type, title, body, created_at")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false })
        .limit(40);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: totemLogs = [] } = useQuery({
    queryKey: ["notif-totem-logs", myId],
    enabled: open && Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("totem_logs")
        .select("id, amount, reason, created_at")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: deliveredParticipations = [] } = useQuery({
    queryKey: ["notif-participations", myId],
    enabled: open && Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("participations")
        .select("id, status, created_at, activities(title)")
        .eq("user_id", myId!)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: friendRequests = [] } = useQuery({
    queryKey: ["notif-friend-requests", myId],
    enabled: open && Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("friendships")
        .select(
          "id, user_id, friend_id, status, created_at, profiles!friendships_user_id_fkey(username, display_name)",
        )
        .or(`user_id.eq.${myId},friend_id.eq.${myId}`)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) return [];
      return data ?? [];
    },
  });

  const { data: pendingMembers = [] } = useQuery({
    queryKey: ["pending-membership-requests"],
    enabled: open && Boolean(isAdmin),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, instagram_handle, created_at")
        .eq("membership_status", "pending")
        .order("created_at", { ascending: false });
      if (error) return [];
      return data ?? [];
    },
  });

  const unifiedNotifications = useMemo<UnifiedNotification[]>(() => {
    const items: UnifiedNotification[] = [];

    for (const n of dbNotifications as Array<Record<string, unknown>>) {
      const nType = String(n.type ?? "");
      const kind: UnifiedNotification["kind"] =
        nType === "like"
          ? "like"
          : nType === "challenge_submitted"
            ? "challenge"
            : nType === "totem"
              ? "totem"
              : "friend";
      items.push({
        id: `db-${String(n.id)}`,
        kind,
        title: String(n.title ?? "Notificación"),
        detail: String(n.body ?? ""),
        created_at: String(n.created_at ?? ""),
      });
    }

    for (const t of totemLogs as Array<Record<string, unknown>>) {
      const amount = Number(t.amount ?? 0);
      const reason = String(t.reason ?? "Movimiento de totems");
      items.push({
        id: `totem-${String(t.id)}`,
        kind: "totem",
        title: `${amount >= 0 ? "+" : ""}${amount} Dreamy totems`,
        detail: `Razón: ${reason}`,
        created_at: String(t.created_at ?? ""),
      });
    }

    for (const p of deliveredParticipations as Array<Record<string, unknown>>) {
      const status = String(p.status ?? "");
      if (
        status === "submitted" ||
        status === "delivered" ||
        status === "approved" ||
        status === "completed"
      ) {
        const act = p.activities as
          | { title?: string | null }
          | { title?: string | null }[]
          | null;
        const actTitle = Array.isArray(act) ? act[0]?.title : act?.title;
        items.push({
          id: `part-${String(p.id)}`,
          kind: "challenge",
          title: `Actividad marcada como entregada: ${actTitle || "Reto"}`,
          detail: `Estado actual: ${status}`,
          created_at: String(p.created_at ?? ""),
        });
      }
    }

    for (const f of friendRequests as Array<Record<string, unknown>>) {
      const sender = f.profiles as { username?: string | null; display_name?: string | null } | null;
      const actorName =
        sender?.display_name?.trim() ||
        (sender?.username ? `@${sender.username}` : "Un miembro");
      const status = String(f.status ?? "pending");
      const isIncoming = String(f.friend_id ?? "") === myId;

      if (status === "pending" && isIncoming) {
        items.push({
          id: `fr-in-${String(f.id)}`,
          kind: "friend",
          title: `${actorName} te envió una solicitud de amistad`,
          detail: "Revisa la sección de Solicitudes en Miembros para responder.",
          created_at: String(f.created_at ?? ""),
        });
      } else if (status === "accepted") {
        items.push({
          id: `fr-ok-${String(f.id)}`,
          kind: "friend",
          title: `Amistad confirmada con ${actorName}`,
          detail: "Ya forman parte de la lista de amigos.",
          created_at: String(f.created_at ?? ""),
        });
      }
    }

    return items.sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [dbNotifications, totemLogs, deliveredParticipations, friendRequests, myId]);

  const createAnnouncement = useMutation({
    mutationFn: async () => {
      if (!isAdmin || !myId) {
        throw new Error("Solo los administradores pueden publicar avisos.");
      }
      const cleanTitle = title.trim();
      const cleanContent = body.trim();
      if (!cleanTitle || !cleanContent) {
        throw new Error("Completa el título y el contenido del aviso.");
      }
      const { data: authData } = await supabase.auth.getUser();
      const authorId = authData.user?.id ?? myId;

      const { error } = await supabase.from("announcements").insert({
        title: cleanTitle,
        content: cleanContent,
        created_by: authorId,
      });
      if (error) throw error;

      return { cleanTitle, cleanContent };
    },
    onSuccess: ({ cleanTitle, cleanContent }) => {
      toast.success("Aviso publicado");
      setTitle("");
      setBody("");
      setCreating(false);
      qc.invalidateQueries({ queryKey: ["announcements-modal"] });
      qc.invalidateQueries({ queryKey: ["latest-announcement-date"] });

      void dispatchPushNotification({
        broadcast: true,
        title: `Nuevo aviso: ${cleanTitle}`,
        body: cleanContent,
        url: "/principal",
      });
    },
    onError: (err: unknown) => {
      const msg =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : err instanceof Error
            ? err.message
            : "No se pudo publicar el aviso.";
      toast.error(msg);
    },
  });

  const deleteAnnouncement = useMutation({
    mutationFn: async (id: string) => {
      if (!isAdmin) return;
      const { error } = await supabase.from("announcements").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_, deletedId) => {
      toast.success("Aviso eliminado");
      setExpandedIds((prev) => prev.filter((itemId) => itemId !== deletedId));
      qc.invalidateQueries({ queryKey: ["announcements-modal"] });
    },
  });

  const reviewMembership = useMutation({
    mutationFn: async ({
      userId,
      nextStatus,
    }: {
      userId: string;
      nextStatus: "approved" | "rejected";
    }) => {
      if (!isAdmin) return;
      const { error } = await supabase
        .from("profiles")
        .update({ membership_status: nextStatus })
        .eq("id", userId);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      const approved = vars.nextStatus === "approved";
      toast.success(approved ? "Solicitud aprobada" : "Solicitud rechazada");
      qc.invalidateQueries({ queryKey: ["pending-membership-requests"] });
      qc.invalidateQueries({ queryKey: ["pending-count"] });

      void dispatchPushNotification({
        userId: vars.userId,
        title: approved ? "¡Solicitud aprobada!" : "Actualización de solicitud",
        body: approved
          ? "Tu solicitud de ingreso a la comunidad fue aprobada."
          : "Tu solicitud de ingreso no fue aprobada.",
        url: approved ? "/principal" : "/auth",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86vh] max-w-lg overflow-y-auto rounded-3xl border bg-card/95 p-5 backdrop-blur">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Megaphone className="size-5 text-primary" />
            Tablero de Avisos
          </DialogTitle>
        </DialogHeader>

        <div
          className={cn(
            "grid gap-1.5 rounded-2xl bg-secondary/65 p-1",
            isAdmin ? "grid-cols-3" : "grid-cols-2",
          )}
        >
          <button
            type="button"
            onClick={() => setTab("general")}
            className={cn(
              "rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors",
              tab === "general"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Avisos Generales
          </button>

          <button
            type="button"
            onClick={() => setTab("notifications")}
            className={cn(
              "rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors",
              tab === "notifications"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Notificaciones
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab("requests")}
              className={cn(
                "rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors",
                tab === "requests"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Solicitudes
            </button>
          )}
        </div>

        {tab === "general" && (
          <div className="space-y-4">
            {isAdmin && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCreating((v) => !v)}
                  className="rounded-full"
                >
                  <Plus className="mr-1.5 size-4" />
                  Nuevo Aviso
                </Button>
              </div>
            )}

            {isAdmin && creating && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createAnnouncement.mutate();
                }}
                className="space-y-3 rounded-2xl border bg-secondary/40 p-3.5"
              >
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Título del aviso"
                  maxLength={90}
                />
                <Textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Escribe el comunicado para la comunidad…"
                  rows={4}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCreating(false)}
                    className="rounded-full"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createAnnouncement.isPending}
                    className="rounded-full bg-dream"
                  >
                    Publicar
                  </Button>
                </div>
              </form>
            )}

            {announcements.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay avisos publicados todavía.
              </p>
            ) : (
              <div className="space-y-3">
                {announcements.map((a) => {
                  const isOpen = expandedIds.includes(a.id);
                  return (
                    <article
                      key={a.id}
                      onClick={() => toggleExpandedItem(a.id)}
                      className={cn(
                        "cursor-pointer rounded-2xl border bg-secondary/45 p-4 transition-colors hover:bg-secondary/60",
                        isOpen && "space-y-3 border-primary/40 bg-secondary/70",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-foreground">{a.title}</h3>
                          <p className="text-[11px] text-muted-foreground">
                            {formatDate(a.created_at)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {isAdmin && (
                            <button
                              type="button"
                              aria-label="Eliminar aviso"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteAnnouncement.mutate(a.id);
                              }}
                              className="rounded-full p-1.5 text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                          <span
                            aria-hidden="true"
                            className="grid size-7 place-items-center rounded-full text-muted-foreground"
                          >
                            <ChevronDown
                              className={cn(
                                "size-4 transition-transform duration-200",
                                isOpen && "rotate-180 text-foreground",
                              )}
                            />
                          </span>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="border-t border-border/60 pt-2.5">
                          <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/95">
                            {a.content}
                          </p>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === "notifications" && (
          <div className="space-y-2.5">
            {unifiedNotifications.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Aún no tienes notificaciones recientes.
              </p>
            ) : (
              unifiedNotifications.map((item) => {
                const isOpen = expandedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleExpandedItem(item.id)}
                    className={cn(
                      "cursor-pointer rounded-2xl border bg-secondary/45 p-3.5 transition-colors hover:bg-secondary/60",
                      isOpen && "border-primary/40 bg-secondary/70",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-background/80">
                        {item.kind === "like" && <Heart className="size-4 text-rose-400" />}
                        {item.kind === "challenge" && (
                          <Trophy className="size-4 text-amber-400" />
                        )}
                        {item.kind === "totem" && <Coins className="size-4 text-primary" />}
                        {item.kind === "friend" && (
                          <UserPlus className="size-4 text-emerald-400" />
                        )}
                        {!["like", "challenge", "totem", "friend"].includes(item.kind) && (
                          <Bell className="size-4 text-muted-foreground" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground">{item.title}</p>
                          <ChevronDown
                            className={cn(
                              "mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200",
                              isOpen && "rotate-180 text-foreground",
                            )}
                          />
                        </div>

                        {item.created_at && (
                          <p className="mt-0.5 text-[11px] text-muted-foreground/80">
                            {formatDate(item.created_at)}
                          </p>
                        )}

                        {isOpen && item.detail && (
                          <div className="mt-2.5 border-t border-border/60 pt-2">
                            <p className="whitespace-pre-line text-xs leading-relaxed text-foreground/90">
                              {item.detail}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === "requests" && isAdmin && (
          <div className="space-y-2.5">
            {pendingMembers.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay solicitudes de ingreso pendientes.
              </p>
            ) : (
              pendingMembers.map((req: Record<string, unknown>) => (
                <div
                  key={String(req.id)}
                  className="flex items-center justify-between gap-3 rounded-2xl border bg-secondary/45 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {String(req.display_name || req.username || "Usuario")}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      @{String(req.username || "")}
                      {req.instagram_handle ? ` · IG: @${String(req.instagram_handle)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        reviewMembership.mutate({
                          userId: String(req.id),
                          nextStatus: "approved",
                        })
                      }
                      className="h-8 rounded-full bg-dream px-3"
                    >
                      <Check className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        reviewMembership.mutate({
                          userId: String(req.id),
                          nextStatus: "rejected",
                        })
                      }
                      className="h-8 rounded-full px-3"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
