import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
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
            <div
              key={m.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card/70 p-4 backdrop-blur transition-all duration-150 hover:bg-card/90 active:scale-[0.98]"
            >
              <Link
                to="/miembros_/$userId"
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
    </div>
  );
}
