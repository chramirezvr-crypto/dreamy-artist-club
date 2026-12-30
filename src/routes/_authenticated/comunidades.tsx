import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  Lock,
  LogOut,
  MoreVertical,
  Pin,
  PinOff,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { useMe } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/dreamy/brand";
import {
  CreateCommunityModal,
  canCreateCommunities,
} from "@/components/dreamy/create-community-modal";
import { cn } from "@/lib/utils";

type CommunityRow = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  avatar_url?: string | null;
  banner_url?: string | null;
  is_default?: boolean | null;
  created_by?: string | null;
};

type MembershipRow = {
  community_id: string;
  user_id: string;
  role?: string | null;
  is_pinned?: boolean | null;
  last_visited_at?: string | null;
};

export const Route = createFileRoute("/_authenticated/comunidades")({
  head: () => ({
    meta: [
      { title: "Comunidades — Moore" },
      { name: "description", content: "Explora, fija y accede a tus comunidades." },
      { property: "og:title", content: "Comunidades — Moore" },
      { property: "og:description", content: "Explora, fija y accede a tus comunidades." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComunidadesPage,
});

function ComunidadesPage() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const myId = me?.profile?.id;

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<CommunityRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: "", time: 0 });

  const allowed = canCreateCommunities(
    me
      ? {
          isOwner: me.isOwner,
          isAdmin: me.isAdmin,
          profile: me.profile as Record<string, unknown>,
        }
      : null,
  );

  const { data: communities = [], isLoading } = useQuery({
    queryKey: ["communities-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("communities")
        .select("id, slug, name, description, avatar_url, banner_url, is_default, created_by")
        .order("is_default", { ascending: false })
        .order("name", { ascending: true });
      if (error) return [];
      return (data ?? []) as CommunityRow[];
    },
  });

  const { data: memberships = [] } = useQuery({
    queryKey: ["community-memberships", myId],
    enabled: Boolean(myId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("community_members")
        .select("community_id, user_id, role, is_pinned, last_visited_at")
        .eq("user_id", myId!);
      if (error) return [];
      return (data ?? []) as MembershipRow[];
    },
  });

  const membershipMap = useMemo(() => {
    const map = new Map<string, MembershipRow>();
    for (const m of memberships) map.set(m.community_id, m);
    return map;
  }, [memberships]);

  const { pinned, recent, others } = useMemo(() => {
    const pinnedList: CommunityRow[] = [];
    const recentList: CommunityRow[] = [];
    const otherList: CommunityRow[] = [];

    for (const c of communities) {
      const m = membershipMap.get(c.id);
      if (m?.is_pinned) {
        pinnedList.push(c);
      } else if (m?.last_visited_at) {
        recentList.push(c);
      } else {
        otherList.push(c);
      }
    }

    recentList.sort((a, b) => {
      const ta = new Date(membershipMap.get(a.id)?.last_visited_at ?? 0).getTime();
      const tb = new Date(membershipMap.get(b.id)?.last_visited_at ?? 0).getTime();
      return tb - ta;
    });

    return {
      pinned: pinnedList,
      recent: recentList,
      others: otherList,
    };
  }, [communities, membershipMap]);

  useEffect(() => {
    if (communities.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !communities.some((c) => c.id === selectedId)) {
      const first = pinned[0] ?? recent[0] ?? communities[0];
      setSelectedId(first.id);
    }
  }, [communities, pinned, recent, selectedId]);

  const selectedCommunity = useMemo(
    () => communities.find((c) => c.id === selectedId) ?? null,
    [communities, selectedId],
  );

  const touchVisit = useMutation({
    mutationFn: async (communityId: string) => {
      if (!myId) return;
      const now = new Date().toISOString();
      const existing = membershipMap.get(communityId);
      if (existing) {
        await supabase
          .from("community_members")
          .update({ last_visited_at: now })
          .eq("community_id", communityId)
          .eq("user_id", myId);
      } else {
        await supabase.from("community_members").insert({
          community_id: communityId,
          user_id: myId,
          role: "member",
          is_pinned: false,
          last_visited_at: now,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["community-memberships", myId] });
    },
  });

  const togglePin = useMutation({
    mutationFn: async ({ communityId, nextPinned }: { communityId: string; nextPinned: boolean }) => {
      if (!myId) throw new Error("Sesión no disponible");
      const now = new Date().toISOString();
      const existing = membershipMap.get(communityId);
      if (existing) {
        const { error } = await supabase
          .from("community_members")
          .update({ is_pinned: nextPinned, last_visited_at: now })
          .eq("community_id", communityId)
          .eq("user_id", myId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("community_members").insert({
          community_id: communityId,
          user_id: myId,
          role: "member",
          is_pinned: nextPinned,
          last_visited_at: now,
        });
        if (error) throw error;
      }
    },
    onSuccess: (_, vars) => {
      toast.success(vars.nextPinned ? "Comunidad fijada" : "Comunidad desfijada");
      queryClient.invalidateQueries({ queryKey: ["community-memberships", myId] });
      setMenuTarget(null);
      setConfirmDelete(false);
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "No se pudo actualizar el fijado");
    },
  });

  const leaveCommunity = useMutation({
    mutationFn: async (community: CommunityRow) => {
      if (!myId) throw new Error("Sesión no disponible");
      if (community.is_default) {
        throw new Error("No puedes salir de la comunidad principal");
      }
      const { error } = await supabase
        .from("community_members")
        .delete()
        .eq("community_id", community.id)
        .eq("user_id", myId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Saliste de la comunidad");
      queryClient.invalidateQueries({ queryKey: ["community-memberships", myId] });
      setMenuTarget(null);
      setConfirmDelete(false);
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "No se pudo salir de la comunidad");
    },
  });

  const deleteCommunity = useMutation({
    mutationFn: async (community: CommunityRow) => {
      if (community.is_default) {
        throw new Error("No se puede eliminar la comunidad principal");
      }
      const { error } = await supabase.from("communities").delete().eq("id", community.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Comunidad eliminada");
      queryClient.invalidateQueries({ queryKey: ["communities-list"] });
      queryClient.invalidateQueries({ queryKey: ["community-memberships", myId] });
      setMenuTarget(null);
      setConfirmDelete(false);
    },
    onError: (e) => {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar la comunidad");
    },
  });

  function openContextMenu(community: CommunityRow) {
    setConfirmDelete(false);
    setMenuTarget(community);
  }

  function handleRailClick(community: CommunityRow) {
    const now = Date.now();
    if (lastTapRef.current.id === community.id && now - lastTapRef.current.time < 320) {
      lastTapRef.current = { id: "", time: 0 };
      openContextMenu(community);
      return;
    }
    lastTapRef.current = { id: community.id, time: now };
    setSelectedId(community.id);
    touchVisit.mutate(community.id);
  }

  function renderRailAvatar(c: CommunityRow, showPinBadge = false) {
    const active = selectedId === c.id;
    return (
      <button
        key={c.id}
        type="button"
        title={c.name}
        aria-label={c.name}
        onClick={() => handleRailClick(c)}
        onContextMenu={(e) => {
          e.preventDefault();
          openContextMenu(c);
        }}
        className={cn(
          "relative mx-auto flex size-12 shrink-0 items-center justify-center rounded-2xl transition-all active:scale-95",
          active
            ? "rounded-2xl ring-2 ring-primary ring-offset-2 ring-offset-background"
            : "hover:rounded-xl",
        )}
      >
        <UserAvatar url={c.avatar_url ?? null} name={c.name} className="size-12 text-base" />
        {showPinBadge && (
          <span className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground shadow">
            <Pin className="size-2.5" />
          </span>
        )}
      </button>
    );
  }

  const menuMembership = menuTarget ? membershipMap.get(menuTarget.id) : undefined;
  const menuIsPinned = Boolean(menuMembership?.is_pinned);
  const canDeleteMenuTarget = Boolean(
    menuTarget &&
      !menuTarget.is_default &&
      (me?.isOwner || me?.isAdmin || (myId && menuTarget.created_by === myId)),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Comunidades</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Doble toque (móvil) o clic derecho (PC) para fijar o salir de una comunidad.
          </p>
        </div>

        <Button
          onClick={() => setCreateOpen(true)}
          variant={allowed ? "default" : "outline"}
          className="rounded-full"
          size="sm"
        >
          {allowed ? <Plus className="mr-1.5 size-4" /> : <Lock className="mr-1.5 size-4" />}
          Crear
        </Button>
      </div>

      {isLoading ? (
        <div className="flex gap-3">
          <div className="h-[420px] w-[72px] animate-pulse rounded-3xl border bg-card/50" />
          <div className="h-[420px] flex-1 animate-pulse rounded-3xl border bg-card/50" />
        </div>
      ) : communities.length === 0 ? (
        <div className="rounded-3xl border bg-card/60 p-10 text-center">
          <Users className="mx-auto mb-2 size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Aún no hay comunidades disponibles.</p>
        </div>
      ) : (
        <div className="flex min-h-[420px] gap-3">
          {/* Rail vertical tipo Amino */}
          <aside
            aria-label="Lista de comunidades"
            className="flex w-[72px] shrink-0 flex-col items-center gap-3 overflow-y-auto rounded-3xl border bg-card/70 px-2 py-3 backdrop-blur"
          >
            {pinned.length > 0 && (
              <div className="flex w-full flex-col items-center gap-2">
                <span className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  <Pin className="size-2.5" />
                </span>
                {pinned.map((c) => renderRailAvatar(c, true))}
                <div className="my-1 h-px w-8 bg-border" />
              </div>
            )}

            {recent.length > 0 && (
              <div className="flex w-full flex-col items-center gap-2">
                <span
                  title="Recientes"
                  className="flex items-center gap-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase"
                >
                  <Clock className="size-3" />
                </span>
                {recent.map((c) => renderRailAvatar(c, false))}
                {others.length > 0 && <div className="my-1 h-px w-8 bg-border" />}
              </div>
            )}

            {others.length > 0 && (
              <div className="flex w-full flex-col items-center gap-2">
                {others.map((c) => renderRailAvatar(c, false))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              title="Crear comunidad"
              aria-label="Crear comunidad"
              className="mt-auto grid size-12 shrink-0 place-items-center rounded-2xl border border-dashed text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {allowed ? <Plus className="size-5" /> : <Lock className="size-4" />}
            </button>
          </aside>

          {/* Vista previa de la comunidad seleccionada */}
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border bg-card/70 backdrop-blur">
            {selectedCommunity ? (
              <>
                <div className="relative h-32 w-full bg-gradient-to-r from-primary/25 via-secondary to-accent/20 sm:h-40">
                  {selectedCommunity.banner_url && (
                    <img
                      src={selectedCommunity.banner_url}
                      alt={`Banner de ${selectedCommunity.name}`}
                      className="h-full w-full object-cover"
                    />
                  )}
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Opciones de comunidad"
                    onClick={() => openContextMenu(selectedCommunity)}
                    className="absolute top-3 right-3 size-8 rounded-full bg-card/85 backdrop-blur"
                  >
                    <MoreVertical className="size-4" />
                  </Button>
                </div>

                <div className="flex flex-1 flex-col gap-4 p-5">
                  <div className="-mt-12 flex flex-wrap items-end justify-between gap-3">
                    <div className="flex items-end gap-3">
                      <UserAvatar
                        url={selectedCommunity.avatar_url ?? null}
                        name={selectedCommunity.name}
                        className="size-16 text-xl ring-4 ring-card sm:size-20"
                      />
                      <div className="pb-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-xl font-bold sm:text-2xl">
                            {selectedCommunity.name}
                          </h2>
                          {selectedCommunity.is_default && (
                            <Badge variant="secondary" className="text-[10px]">
                              Principal
                            </Badge>
                          )}
                          {membershipMap.get(selectedCommunity.id)?.is_pinned && (
                            <Badge className="gap-1 text-[10px]">
                              <Pin className="size-2.5" />
                              Fijada
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">/{selectedCommunity.slug}</p>
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-muted-foreground">
                    {selectedCommunity.description || "Comunidad artística dentro de Moore."}
                  </p>

                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button
                      variant="outline"
                      className="rounded-full"
                      onClick={() =>
                        togglePin.mutate({
                          communityId: selectedCommunity.id,
                          nextPinned: !membershipMap.get(selectedCommunity.id)?.is_pinned,
                        })
                      }
                    >
                      {membershipMap.get(selectedCommunity.id)?.is_pinned ? (
                        <>
                          <PinOff className="mr-1.5 size-4" />
                          Desfijar
                        </>
                      ) : (
                        <>
                          <Pin className="mr-1.5 size-4" />
                          Fijar comunidad
                        </>
                      )}
                    </Button>

                    <Button
                      variant="ghost"
                      className="rounded-full"
                      onClick={() => openContextMenu(selectedCommunity)}
                    >
                      Más opciones
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}

      {/* Menú contextual (doble toque en móvil / clic derecho en PC) */}
      <Dialog
        open={Boolean(menuTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setMenuTarget(null);
            setConfirmDelete(false);
          }
        }}
      >
        <DialogContent className="max-w-sm rounded-3xl">
          {menuTarget && (
            <>
              <DialogHeader className="flex-row items-center gap-3 space-y-0 text-left">
                <UserAvatar
                  url={menuTarget.avatar_url ?? null}
                  name={menuTarget.name}
                  className="size-11"
                />
                <div className="min-w-0">
                  <DialogTitle className="truncate font-display text-lg">
                    {menuTarget.name}
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Opciones de esta comunidad
                  </DialogDescription>
                </div>
              </DialogHeader>

              <div className="space-y-2 pt-2">
                <Button
                  variant="secondary"
                  className="w-full justify-start rounded-2xl"
                  disabled={togglePin.isPending}
                  onClick={() =>
                    togglePin.mutate({
                      communityId: menuTarget.id,
                      nextPinned: !menuIsPinned,
                    })
                  }
                >
                  {menuIsPinned ? (
                    <>
                      <PinOff className="mr-2 size-4" />
                      Desfijar comunidad
                    </>
                  ) : (
                    <>
                      <Pin className="mr-2 size-4" />
                      Fijar comunidad
                    </>
                  )}
                </Button>

                <Button
                  variant="outline"
                  className="w-full justify-start rounded-2xl"
                  disabled={Boolean(menuTarget.is_default) || leaveCommunity.isPending}
                  onClick={() => leaveCommunity.mutate(menuTarget)}
                >
                  <LogOut className="mr-2 size-4" />
                  {menuTarget.is_default
                    ? "Salir (principal protegida)"
                    : "Salir de la comunidad"}
                </Button>

                {canDeleteMenuTarget && !confirmDelete && (
                  <Button
                    variant="destructive"
                    className="w-full justify-start rounded-2xl"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="mr-2 size-4" />
                    Eliminar comunidad
                  </Button>
                )}

                {canDeleteMenuTarget && confirmDelete && (
                  <div className="space-y-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-3">
                    <p className="text-xs text-foreground">
                      ¿Seguro que quieres eliminar <strong>{menuTarget.name}</strong>? Esta acción
                      no se puede deshacer.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="flex-1 rounded-full"
                        onClick={() => setConfirmDelete(false)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="flex-1 rounded-full"
                        disabled={deleteCommunity.isPending}
                        onClick={() => deleteCommunity.mutate(menuTarget)}
                      >
                        Sí, eliminar
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <CreateCommunityModal open={createOpen} onOpenChange={setCreateOpen} allowed={allowed} />
    </div>
  );
}
