import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";
import { STATUS_LABEL, formatDate } from "@/lib/dreamy";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Mi perfil — Dreamy & Artist" },
      { name: "description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:title", content: "Mi perfil — Dreamy & Artist" },
      { property: "og:description", content: "Tu perfil, tus Dreamy totems y su historial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [bio, setBio] = useState("");
  const [avatar, setAvatar] = useState("");

  useEffect(() => {
    if (me) {
      setBio(me.profile.bio ?? "");
      setAvatar(me.profile.avatar_url ?? "");
    }
  }, [me]);

  const uid = me?.profile.id;
  const { data: logs } = useQuery({
    queryKey: ["logs", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase.from("totem_logs").select("*").eq("user_id", uid!).order("created_at", { ascending: false });
      return data ?? [];
    },
  });
  const { data: mine } = useQuery({
    queryKey: ["my-parts", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("participations")
        .select("id, status, activities(title, deadline)")
        .eq("user_id", uid!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("profiles")
        .update({ bio: bio.trim() || null, avatar_url: avatar.trim() || null })
        .eq("id", uid!);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Perfil actualizado");
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: () => toast.error("No se pudo guardar"),
  });

  if (!me) return <p className="text-muted-foreground">Cargando…</p>;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
      <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
        <div className="flex items-center gap-4">
          <UserAvatar url={me.profile.avatar_url} name={me.profile.username} className="size-16 text-2xl" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold">@{me.profile.username}</h1>
            <Badge variant="secondary" className="mt-1">{me.isAdmin ? "Admin" : "Miembro"}</Badge>
          </div>
        </div>
        <div className="mt-6 rounded-2xl bg-dream p-5 text-primary-foreground shadow-glow">
          <p className="text-sm font-medium opacity-80">Dreamy totems</p>
          <p className="font-display text-5xl font-bold" data-testid="totem-balance">🪬 {me.profile.totems}</p>
        </div>
        <form
          className="mt-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="avatar">Avatar (enlace a imagen)</Label>
            <Input id="avatar" value={avatar} onChange={(e) => setAvatar(e.target.value)} placeholder="https://…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bio">Bio</Label>
            <Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} placeholder="Cuéntanos qué te inspira…" />
          </div>
          <Button type="submit" disabled={save.isPending} className="rounded-full bg-dream">Guardar perfil</Button>
        </form>
      </section>

      <div className="space-y-6">
        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <h2 className="text-xl font-semibold">Historial de totems</h2>
          {logs?.length ? (
            <ul className="mt-4 divide-y">
              {logs.map((l) => (
                <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{l.reason}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(l.created_at)}</p>
                  </div>
                  <span className={cn("font-semibold", l.amount > 0 ? "text-accent" : "text-destructive")}>
                    {l.amount > 0 ? "+" : ""}{l.amount}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Aún no tienes movimientos.</p>
          )}
        </section>
        <section className="rounded-3xl border bg-card/70 p-6 backdrop-blur">
          <h2 className="text-xl font-semibold">Mis retos</h2>
          {mine?.length ? (
            <ul className="mt-4 divide-y">
              {mine.map((p) => (
                <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
                  <p className="truncate text-sm">{p.activities?.title}</p>
                  <Badge variant="secondary">{STATUS_LABEL[p.status]}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">Todavía no participas en ningún reto.</p>
          )}
        </section>
      </div>
    </div>
  );
}
