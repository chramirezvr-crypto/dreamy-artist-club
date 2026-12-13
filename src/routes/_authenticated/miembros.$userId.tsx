import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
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
  const startPos = useRef<{ x: number; y: number } | null>(null);
  const movedTooMuch = useRef(false);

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold sm:text-4xl">Miembros de la comunidad</h1>
        <p className="mt-1 text-muted-foreground">
          Artistas que participan en los retos y suman Dreamy totems.
        </p>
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
            <Link
              key={m.id}
              to="/miembros/$userId"
              params={{ userId: m.id }}
              onPointerDown={(e) => {
                movedTooMuch.current = false;
                startPos.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!startPos.current) return;
                if (
                  Math.abs(e.clientX - startPos.current.x) > 14 ||
                  Math.abs(e.clientY - startPos.current.y) > 14
                ) {
                  movedTooMuch.current = true;
                }
              }}
              onPointerUp={() => {
                startPos.current = null;
              }}
              onClick={(e) => {
                if (movedTooMuch.current) {
                  e.preventDefault();
                  movedTooMuch.current = false;
                }
              }}
              className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border bg-card/70 p-4 backdrop-blur transition-colors hover:bg-card/90 active:scale-[0.99] sm:flex"
            >
              <UserAvatar url={m.avatar_url} name={m.username} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-semibold">@{m.username}</p>
                  <Badge variant="secondary">{m.isAdmin ? "Admin" : "Miembro"}</Badge>
                </div>
                {m.instagram_handle && (
                  <a
                    href={`https://instagram.com/${m.instagram_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="mt-0.5 inline-block text-sm text-primary underline-offset-2 hover:underline"
                  >
                    @{m.instagram_handle}
                  </a>
                )}
              </div>
              <div className="col-span-2 flex items-center justify-end sm:col-span-1">
                <Totems value={m.totems} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
