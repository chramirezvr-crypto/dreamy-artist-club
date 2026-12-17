import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, HelpCircle, MoreVertical, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Totems, UserAvatar } from "@/components/dreamy/brand";

export const Route = createFileRoute("/_authenticated/miembros")({
  head: () => ({
    meta: [
      { title: "Miembros — Dreamy & Artist" },
      { name: "description", content: "Conoce a los artistas y miembros de Dreamy & Artist." },
      { property: "og:title", content: "Miembros — Dreamy & Artist" },
      { property: "og:description", content: "Conoce a los artistas y miembros de Dreamy & Artist." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MembersPage,
});

function MembersPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const myId = me?.profile.id;

  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [friendRequestsOpen, setFriendRequestsOpen] = useState(false);

  const { data: members, isLoading, isError } = useQuery({
    queryKey: ["community-members"],
    queryFn: async () => {
      const [{ data: profiles, error: pErr }, { data: roles, error: rErr }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, username, avatar_url, instagram_handle, totems, is_banned")
          .eq("is_banned", false)
          .order("totems", { ascending: false }),
        supabase.from("user_roles").select("user_id, role").eq("role", "admin"),
      ]);

      if (pErr) throw pErr;
      if (rErr) throw rErr;

      const admins = new Set((roles ?? []).map((r) => r.user_id));
      return (profiles ?? []).map((p) => ({
        ...p,
        isAdmin: admins.has(p.id),
      }));
    },
  });

  const { data: incomingFriendRequests = [], refetch: refetchFriendRequests } = useQuery({
    queryKey: ["incoming-friend-requests", myId],
    enabled: Boolean(myId),
    refetchInterval: 30000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("friendships")
        .select(
          "id, user_id, created_at, profiles!friendships_user_id_fkey(id, username, display_name, avatar_url)",
        )
        .eq("friend_id", myId!)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) return [];
      return data ?? [];
    },
  });

  const respondFriendRequest = useMutation({
    mutationFn: async ({
      requestId,
      nextStatus,
    }: {
      requestId: string;
      nextStatus: "accepted" | "rejected";
    }) => {
      const { error } = await supabase
        .from("friendships")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      toast.success(vars.nextStatus === "accepted" ? "¡Solicitud aceptada!" : "Solicitud rechazada");
      refetchFriendRequests();
      if (myId) {
        qc.invalidateQueries({ queryKey: ["profile-friends-count", myId] });
      }
      qc.invalidateQueries({ queryKey: ["notif-friend-requests", myId] });
    },
    onError: () => toast.error("No se pudo actualizar la solicitud."),
  });

  return (
    <div className="space-y-6">
      <div>
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Miembros</h1>

            <button
              type="button"
              onClick={() => setFriendRequestsOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-full border bg-card/80 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-secondary active:scale-95"
            >
              <UserPlus className="size-3.5 text-primary" />
              Solicitudes
              {incomingFriendRequests.length > 0 && (
                <span className="relative flex size-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-85" />
                  <span className="relative inline-flex size-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
                </span>
              )}
            </button>
          </div>

          <div className="relative">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Opciones de Miembros"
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
            <p>Artistas que participan en los retos y suman Dreamy totems.</p>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="shrink-0 text-xs text-foreground underline-offset-2 hover:underline"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>

      {isLoading && <p className="text-muted-foreground">Cargando miembros…</p>}

      {isError && (
        <p className="rounded-2xl border p-8 text-center text-muted-foreground">
          No pudimos cargar la lista de miembros en este momento.
        </p>
      )}

      {!isLoading && !isError && (!members || members.length === 0) && (
        <p className="rounded-2xl border p-8 text-center text-muted-foreground">
          Aún no hay miembros activos para mostrar.
        </p>
      )}

      {!isLoading && !isError && members && members.length > 0 && (
        <div className="space-y-3">
          {members.map((m) => (
            <div
              key={m.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card/70 p-4 backdrop-blur transition-all duration-150 hover:bg-card/90 active:scale-[0.98]"
            >
              <Link
                to="/miembros/$userId"
                params={{ userId: m.id }}
                className="flex min-w-0 items-center gap-3"
              >
                <UserAvatar url={m.avatar_url} name={m.username} className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">@{m.username}</p>
                    <Badge variant="secondary">{m.isAdmin ? "Admin" : "Miembro"}</Badge>
                  </div>
                  {m.instagram_handle && (
                    <span className="mt-0.5 block truncate text-sm text-primary">
                      @{m.instagram_handle}
                    </span>
                  )}
                </div>
              </Link>

              <div className="flex flex-col items-end gap-1.5">
                <Totems value={m.totems} />
                {m.instagram_handle && (
                  <a
                    href={`https://instagram.com/${m.instagram_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                  >
                    Ver IG
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Ventana de Solicitudes de amistad con estilo del Tablero de Avisos */}
      <Dialog open={friendRequestsOpen} onOpenChange={setFriendRequestsOpen}>
        <DialogContent className="max-h-[82vh] max-w-md overflow-y-auto rounded-3xl border bg-card/95 p-5 backdrop-blur">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <UserPlus className="size-5 text-primary" />
              Solicitudes de amistad
            </DialogTitle>
          </DialogHeader>

          {incomingFriendRequests.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No tienes solicitudes de amistad pendientes.
            </p>
          ) : (
            <div className="space-y-2.5">
              {incomingFriendRequests.map((req: Record<string, unknown>) => {
                const sender = req.profiles as {
                  username?: string | null;
                  display_name?: string | null;
                  avatar_url?: string | null;
                } | null;
                const name = sender?.display_name?.trim() || sender?.username || "Miembro";
                return (
                  <div
                    key={String(req.id)}
                    className="flex items-center justify-between gap-3 rounded-2xl border bg-secondary/45 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar url={sender?.avatar_url} name={name} className="size-10 shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{name}</p>
                        {sender?.username && (
                          <p className="truncate text-xs text-muted-foreground">@{sender.username}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        disabled={respondFriendRequest.isPending}
                        onClick={() =>
                          respondFriendRequest.mutate({
                            requestId: String(req.id),
                            nextStatus: "accepted",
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
                        disabled={respondFriendRequest.isPending}
                        onClick={() =>
                          respondFriendRequest.mutate({
                            requestId: String(req.id),
                            nextStatus: "rejected",
                          })
                        }
                        className="h-8 rounded-full px-3"
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
