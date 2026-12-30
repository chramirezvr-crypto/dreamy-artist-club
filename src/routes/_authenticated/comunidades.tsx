import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Lock, Plus, Users } from "lucide-react";
import { supabase } from "@/lib/db";
import { useMe } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/dreamy/brand";
import {
  CreateCommunityModal,
  canCreateCommunities,
} from "@/components/dreamy/create-community-modal";

type CommunityRow = {
  id: string;
  slug: string;
  name: string;
  description?: string | null;
  avatar_url?: string | null;
  is_default?: boolean | null;
};

export const Route = createFileRoute("/_authenticated/comunidades")({
  head: () => ({
    meta: [
      { title: "Comunidades — Moore" },
      { name: "description", content: "Explora y accede a tus comunidades." },
      { property: "og:title", content: "Comunidades — Moore" },
      { property: "og:description", content: "Explora y accede a tus comunidades." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ComunidadesPage,
});

function ComunidadesPage() {
  const { data: me } = useMe();
  const [createOpen, setCreateOpen] = useState(false);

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
        .select("id, slug, name, description, avatar_url, is_default")
        .order("is_default", { ascending: false })
        .order("name", { ascending: true });
      if (error) return [];
      return (data ?? []) as CommunityRow[];
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Comunidades</h1>
          <p className="text-sm text-muted-foreground">
            Elige una comunidad para ver su feed, retos y Coins internos.
          </p>
        </div>

        <Button
          onClick={() => setCreateOpen(true)}
          variant={allowed ? "default" : "outline"}
          className="rounded-full"
        >
          {allowed ? <Plus className="mr-1.5 size-4" /> : <Lock className="mr-1.5 size-4" />}
          Crear comunidad
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-3xl border bg-card/50" />
          ))}
        </div>
      ) : communities.length === 0 ? (
        <div className="rounded-3xl border bg-card/60 p-8 text-center">
          <Users className="mx-auto mb-2 size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Aún no hay comunidades disponibles.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {communities.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-3.5 rounded-3xl border bg-card/70 p-4 transition-colors hover:bg-card"
            >
              <UserAvatar url={c.avatar_url ?? null} name={c.name} className="size-12 text-base" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate font-display text-base font-semibold">{c.name}</p>
                  {c.is_default && (
                    <Badge variant="secondary" className="shrink-0 text-[10px]">
                      Principal
                    </Badge>
                  )}
                </div>
                <p className="line-clamp-1 text-xs text-muted-foreground">
                  {c.description || "Comunidad artística en Moore"}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateCommunityModal open={createOpen} onOpenChange={setCreateOpen} allowed={allowed} />
    </div>
  );
}
