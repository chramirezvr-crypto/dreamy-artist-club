import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
  if (isLoading) return <p className="text-muted-foreground">Cargando…</p>;
  if (!me?.isAdmin)
    return <p className="rounded-2xl border p-10 text-center text-muted-foreground">Esta sección es solo para administradores.</p>;
  return (
    <div>
      <h1 className="text-3xl font-bold sm:text-4xl">Panel de administración</h1>
      <Tabs defaultValue="activities" className="mt-6">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="activities">Retos</TabsTrigger>
          <TabsTrigger value="participations">Participaciones</TabsTrigger>
          <TabsTrigger value="members">Miembros</TabsTrigger>
          <TabsTrigger value="bans">Banneos</TabsTrigger>
          <TabsTrigger value="brand">Identidad</TabsTrigger>
        </TabsList>
        <TabsContent value="activities"><ActivitiesAdmin /></TabsContent>
        <TabsContent value="participations"><ParticipationsAdmin /></TabsContent>
        <TabsContent value="members"><MembersAdmin myId={me.profile.id} banned={false} /></TabsContent>
        <TabsContent value="bans"><MembersAdmin myId={me.profile.id} banned /></TabsContent>
        <TabsContent value="brand"><BrandingAdmin /></TabsContent>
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
      <Button onClick={() => setEditing("new")} className="rounded-full bg-dream"><Plus className="size-4" /> Nuevo reto</Button>
      {data?.map((a) => (
        <div key={a.id} className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
          <div className="min-w-0">
            <p className="truncate font-semibold">{a.title}</p>
            <p className="text-xs text-muted-foreground">{TYPE_LABEL[a.type]} · {formatDate(a.deadline)} · <TotemIcon /> {a.reward}</p>
          </div>
          <div className="flex gap-1">
            <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditing(a)}><Pencil className="size-4" /></Button>
            <Button size="icon" variant="ghost" aria-label="Eliminar" onClick={() => confirm(`¿Eliminar "${a.title}"?`) && del.mutate(a.id)}>
              <Trash2 className="size-4 text-destructive" />
            </Button>
          </div>
        </div>
      ))}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === "new" ? "Nuevo reto" : "Editar reto"}</DialogTitle></DialogHeader>
          {editing !== null && <ActivityForm activity={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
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
  const [deadline, setDeadline] = useState(activity ? toLocalInput(activity.deadline) : toLocalInput(new Date(Date.now() + 86400000).toISOString()));
  const [reward, setReward] = useState(String(activity?.reward ?? 10));

  const save = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("El título es obligatorio");
      const row = { title: title.trim(), description: description.trim(), type, deadline: new Date(deadline).toISOString(), reward: Number(reward) || 0 };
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
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="space-y-2"><Label htmlFor="t">Título</Label><Input id="t" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="d">Descripción</Label><Textarea id="d" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Tipo</Label>
          <Select value={type} onValueChange={(v) => setType(v as ActivityType)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{ACTIVITY_TYPES.map((t) => <SelectItem key={t} value={t}>{TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2"><Label htmlFor="r">Recompensa (totems)</Label><Input id="r" type="number" value={reward} onChange={(e) => setReward(e.target.value)} /></div>
      </div>
      <div className="space-y-2"><Label htmlFor="dl">Fecha límite</Label><Input id="dl" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
      <Button type="submit" disabled={save.isPending} className="w-full rounded-full bg-dream">Guardar</Button>
    </form>
  );
}

function ParticipationsAdmin() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["admin-parts"],
    queryFn: async () =>
      (await supabase.from("participations").select("id, status, rewarded, activity_id, activities(title, reward), profiles(username)").order("created_at", { ascending: false })).data ?? [],
  });
  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: ParticipationStatus }) => {
      const { error } = await supabase.rpc("admin_set_participation", { _participation_id: v.id, _status: v.status });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estado actualizado");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (!data?.length) return <p className="text-muted-foreground">Aún no hay participaciones.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Marcar como “Completado” suma la recompensa del reto automáticamente (una sola vez).</p>
      {data.map((p) => (
        <div key={p.id} className={`${card} grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3`}>
          <div className="min-w-0">
            <p className="truncate font-semibold">@{p.profiles?.username}</p>
            <p className="truncate text-xs text-muted-foreground">{p.activities?.title} · <TotemIcon /> {p.activities?.reward}</p>
          </div>
          <Select value={p.status} onValueChange={(v) => setStatus.mutate({ id: p.id, status: v as ParticipationStatus })}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      ))}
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
    onSuccess: () => { toast.success("Miembro baneado"); setBanTarget(null); setBanReason(""); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const unban = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("admin_unban_user", { _user_id: id });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Miembro readmitido"); qc.invalidateQueries(); },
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
      const { error } = await supabase.rpc("admin_set_role", { _user_id: v.id, _make_admin: v.makeAdmin });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries(),
    onError: (e) => toast.error(errMsg(e)),
  });

  const list = (data ?? []).filter((p) => p.is_banned === banned);
  return (
    <div className="space-y-3">
      {list.length === 0 && (
        <p className="rounded-2xl border p-8 text-center text-muted-foreground">{banned ? "No hay miembros baneados." : "No hay miembros activos."}</p>
      )}
      {list.map((p) => (
        <div key={p.id} className={`${card} grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 sm:flex`}>
          <UserAvatar url={p.avatar_url} name={p.username} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">@{p.username}</p>
            <Badge variant="secondary">{p.isAdmin ? "Admin" : banned ? "Baneado" : "Miembro"}</Badge>
            {p.instagram_handle ? (
              <a href={`https://instagram.com/${p.instagram_handle}`} target="_blank" rel="noreferrer" className="ml-2 text-sm text-primary underline-offset-2 hover:underline">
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
              <Button size="sm" variant="outline" disabled={unban.isPending} onClick={() => unban.mutate(p.id)}>Readmitir</Button>
            ) : (
              p.id !== myId && !p.isAdmin && (
                <Button size="sm" variant="destructive" onClick={() => setBanTarget(p)}>Banear miembro</Button>
              )
            )}
            <Button size="sm" variant="outline" onClick={() => setTarget(p)}>Ajustar totems</Button>
            {p.id !== myId && (
              <Button size="sm" variant="ghost" onClick={() => toggleAdmin.mutate({ id: p.id, makeAdmin: !p.isAdmin })}>
                {p.isAdmin ? "Quitar admin" : "Hacer admin"}
              </Button>
            )}
          </div>
        </div>
      ))}
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Ajustar totems de @{target?.username}</DialogTitle></DialogHeader>
          {target && <AdjustForm userId={target.id} onDone={() => setTarget(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={banTarget !== null} onOpenChange={(o) => !o && setBanTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Banear a @{banTarget?.username}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ban-reason">Motivo</Label>
              <Textarea id="ban-reason" value={banReason} onChange={(e) => setBanReason(e.target.value)} placeholder="Ej. Rompió las reglas de la comunidad" />
            </div>
            <Button variant="destructive" className="w-full" disabled={ban.isPending || !banReason.trim()} onClick={() => banTarget && ban.mutate({ id: banTarget.id, reason: banReason })}>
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
      const { error } = await supabase.rpc("admin_adjust_totems", { _user_id: userId, _amount: n * sign, _reason: reason });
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
      <div className="space-y-2"><Label htmlFor="amt">Cantidad</Label><Input id="amt" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="rsn">Motivo</Label><Input id="rsn" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Ganó el concurso de ilustración" /></div>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={adjust.isPending} onClick={() => adjust.mutate(1)} className="bg-dream">Sumar</Button>
        <Button disabled={adjust.isPending} variant="destructive" onClick={() => adjust.mutate(-1)}>Descontar</Button>
      </div>
    </div>
  );
}
