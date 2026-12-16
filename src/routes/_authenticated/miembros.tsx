import { useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { HelpCircle, MoreVertical } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

function cleanHandle(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  return cleaned.length > 0 ? cleaned : null;
}

function MembersPage() {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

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

  function handleTouchStart(e: React.TouchEvent<HTMLDivElement>) {
    if (menuOpen) {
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

    if (Math.abs(dx) >= 75) {
      if (dx < 0) {
        // Deslizar a la izquierda -> ir a Perfil
        navigate({ to: "/perfil" });
      } else {
        // Deslizar a la derecha -> volver a Retos
        navigate({ to: "/retos" });
      }
    }
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
        transition: isSwiping ? "none" : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      }}
      className="space-y-6 will-change-transform"
    >
      <div>
        <div className="relative flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold sm:text-3xl sm:font-bold">Miembros</h1>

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
          {members.map((m) => {
            const igHandle = cleanHandle(m.instagram_handle);

            return (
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
                    {igHandle && (
                      <span className="mt-0.5 block truncate text-sm text-primary">
                        @{igHandle}
                      </span>
                    )}
                  </div>
                </Link>

                <div className="flex flex-col items-end gap-1.5">
                  <Totems value={m.totems} />
                  {igHandle && (
                    <a
                      href={`https://instagram.com/${igHandle}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                    >
                      Ver IG
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
