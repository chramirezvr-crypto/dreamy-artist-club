import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Globe, Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TotemIcon, UserAvatar } from "@/components/dreamy/brand";
import { STATUS_LABEL, type ParticipationStatus } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/miembros_/$userId")({
  head: () => ({
    meta: [
      { title: "Perfil de artista — Dreamy & Artist" },
      { name: "description", content: "Explora el perfil, tags, totems y retos de un miembro de Dreamy & Artist." },
      { property: "og:title", content: "Perfil de artista — Dreamy & Artist" },
      { property: "og:description", content: "Explora el perfil, tags, totems y retos de un miembro de Dreamy & Artist." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MemberDetailPage,
});

function makeGlyph({ text }: { text: string }) {
  return function G({ className }: { className?: string }) {
    return <span className={cn("inline-grid place-items-center text-[10px] font-bold", className)}>{text}</span>;
  };
}

const SOCIALS = [
  { key: "instagram", label: "Instagram", icon: Instagram, base: "https://instagram.com/" },
  { key: "tiktok", label: "TikTok", icon: makeGlyph({ text: "TT" }), base: "https://tiktok.com/@" },
  { key: "x", label: "X", icon: makeGlyph({ text: "X" }), base: "https://x.com/" },
  { key: "artstation", label: "ArtStation", icon: makeGlyph({ text: "AS" }), base: "https://artstation.com/" },
  { key: "behance", label: "Behance", icon: makeGlyph({ text: "Be" }), base: "https://behance.net/" },
  { key: "web", label: "Portafolio", icon: Globe, base: "https://" },
];

function socialHref(key: string, value: string) {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const base = SOCIALS.find((s) => s.key === key)?.base ?? "https://";
  return base + (key === "web" ? v : v.replace(/^@/, ""));
}

function MemberDetailPage() {
  const { userId } = Route.useParams();
  const [previewOpen, setPreviewOpen] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["member-detail", userId],
    queryFn: async () => {
      const [{ data: profile, error: pErr }, { data: roles }, { data: tagRows }, { data: participations }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("id, username, display_name, avatar_url, bio, socials, instagram_handle, totems, is_banned")
            .eq("id", userId)
            .single(),
          supabase.from("user_roles").select("user_id").eq("user_id", userId).eq("role", "admin"),
          supabase.from("profile_tags").select("tags(id, name)").eq("user_id", userId),
          supabase
            .from("participations")
            .select("id, status, activities(title)")
            .eq("user_id", userId)
            .order("created_at", { ascending: false }),
        ]);

      if (pErr || !profile || profile.is_banned) {
        throw pErr ?? new Error("Perfil no disponible");
      }

      const tags = (tagRows ?? [])
        .map((r) => {
          const t = r.tags as { id: string; name: string } | { id: string; name: string }[] | null;
          return Array.isArray(t) ? t[0] : t;
        })
        .filter((t): t is { id: string; name: string } => Boolean(t?.name));

      const normalizedParticipations = (participations ?? []).map((p) => {
        const act = p.activities as { title: string } | { title: string }[] | null;
        const activityObj = Array.isArray(act) ? act[0] : act;
        return {
          id: p.id,
          status: p.status as ParticipationStatus,
          title: activityObj?.title ?? "Reto",
        };
      });

      return {
        profile,
        isAdmin: (roles?.length ?? 0) > 0,
        tags,
        participations: normalizedParticipations,
      };
    },
  });

  if (isLoading) {
    return <p className="text-muted-foreground">Cargando perfil…</p>;
  }

  if (isError || !data) {
    return (
      <div className="space-y-4 rounded-3xl border bg-card/70 p-8 text-center backdrop-blur">
        <p className="text-muted-foreground">No encontramos este perfil o ya no está disponible.</p>
        <Button asChild variant="outline" className="rounded-full">
          <Link to="/miembros">
            <ArrowLeft className="mr-1.5 size-4" /> Volver a Miembros
          </Link>
        </Button>
      </div>
    );
  }

  const { profile, isAdmin, tags, participations } = data;
  const savedSocials = (profile.socials as Record<string, string> | null) ?? {};
  const activeSocials = SOCIALS.filter((s) => savedSocials[s.key]?.trim());

  return (
    <div className="space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 rounded-full text-muted-foreground hover:text-foreground">
          <Link to="/miembros">
            <ArrowLeft className="mr-1.5 size-4" /> Volver a Miembros
          </Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label="Ver foto de perfil en grande"
              className="shrink-0 rounded-full transition-transform active:scale-95"
            >
              <UserAvatar url={profile.avatar_url} name={profile.username} className="size-20 text-3xl" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold">{profile.display_name || `@${profile.username}`}</h1>
              {profile.display_name && <p className="truncate text-sm text-muted-foreground">@{profile.username}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{isAdmin ? "Admin" : "Miembro"}</Badge>
                {profile.instagram_handle && (
                  <a
                    href={`https://instagram.com/${profile.instagram_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary underline-offset-2 hover:underline"
                  >
                    @{profile.instagram_handle}
                  </a>
                )}
              </div>
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 whitespace-pre-line text-sm text-muted-foreground">{profile.bio}</p>
          )}

          {activeSocials.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {activeSocials.map((s) => (
                <a
                  key={s.key}
                  href={socialHref(s.key, savedSocials[s.key] ?? "")}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-secondary/60 px-3 py-1 text-xs transition-colors hover:bg-secondary"
                >
                  <s.icon className="size-3.5" /> {s.label}
                </a>
              ))}
            </div>
          )}

          {tags.length > 0 && (
            <div className="mt-5">
              <p className="text-sm font-medium">Tags</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {tags.map((t) => (
                  <span
                    key={t.id}
                    className="rounded-full border bg-secondary/50 px-3 py-1 text-xs text-muted-foreground"
                  >
                    #{t.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 rounded-2xl bg-dream p-5 text-primary-foreground shadow-glow">
            <p className="text-sm font-medium opacity-80">Dreamy totems</p>
            <p className="font-display text-5xl font-bold">
              <TotemIcon /> {profile.totems}
            </p>
          </div>
        </section>

        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <h2 className="text-xl font-semibold">Retos</h2>
          {participations.length > 0 ? (
            <ul className="mt-4 divide-y">
              {participations.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <p className="truncate text-sm">{p.title}</p>
                  <Badge variant="secondary">{STATUS_LABEL[p.status]}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Aún no participa en ningún reto.</p>
          )}
        </section>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-sm border bg-card/95 p-4 backdrop-blur">
          <DialogHeader>
            <DialogTitle className="truncate text-base">@{profile.username}</DialogTitle>
          </DialogHeader>
          <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border bg-secondary/40">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={`Foto de perfil de @${profile.username}`}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-5xl font-bold text-muted-foreground">
                {profile.username.charAt(0).toUpperCase() || "?"}
              </span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
