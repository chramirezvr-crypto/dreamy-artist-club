import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Trash2, CheckCircle2, XCircle, ExternalLink, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { sendAnnouncementPushFn } from "@/lib/push-server";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin?: boolean;
}

export function AvisosModal({ open, onOpenChange, isAdmin }: Props) {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);

  // Consulta de avisos generales
  const { data: avisos = [] } = useQuery({
    queryKey: ["announcements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  // Consulta de solicitudes pendientes (solo administradores)
  const { data: solicitudes = [] } = useQuery({
    queryKey: ["pending-members"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, instagram_handle, created_at")
        .eq("membership_status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: open && isAdmin,
  });

  async function handleCreateAviso(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || !cleanContent) return;

    setBusy(true);
    const { error } = await supabase.from("announcements").insert({
      title: cleanTitle,
      content: cleanContent,
    });

    if (error) {
      setBusy(false);
      toast.error("No se pudo publicar el aviso");
      return;
    }

    toast.success("Aviso publicado");
    setTitle("");
    setContent("");
    setShowForm(false);
    queryClient.invalidateQueries({ queryKey: ["announcements"] });

    // Esperar a que se dispare la server function de notificación push
    try {
      await sendAnnouncementPushFn({
        data: { title: cleanTitle, content: cleanContent },
      });
    } catch (err) {
      console.error("Error push:", err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAviso(id: string) {
    if (!confirm("¿Deseas eliminar este aviso?")) return;
    const { error } = await supabase.from("announcements").delete().eq("id", id);
    if (error) {
      toast.error("Error al eliminar");
      return;
    }
    toast.success("Aviso eliminado");
    queryClient.invalidateQueries({ queryKey: ["announcements"] });
  }

  async function handleApprove(userId: string) {
    const { error } = await (supabase.rpc as any)("admin_approve_member", { _user_id: userId });
    if (error) {
      toast.error("Error al aprobar miembro");
      return;
    }
    toast.success("Miembro aceptado en la comunidad");
    queryClient.invalidateQueries({ queryKey: ["pending-members"] });
    queryClient.invalidateQueries({ queryKey: ["miembros"] });
  }

  async function handleReject(userId: string) {
    if (!confirm("¿Rechazar solicitud de acceso de este usuario?")) return;
    const { error } = await (supabase.rpc as any)("admin_reject_member", { _user_id: userId });
    if (error) {
      toast.error("Error al rechazar solicitud");
      return;
    }
    toast.info("Solicitud rechazada");
    queryClient.invalidateQueries({ queryKey: ["pending-members"] });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <Megaphone className="size-5 text-primary" />
            Tablero de Avisos
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="avisos" className="w-full">
          <TabsList className={`grid w-full ${isAdmin ? "grid-cols-2" : "grid-cols-1"} rounded-full`}>
            <TabsTrigger value="avisos" className="rounded-full">Avisos Generales</TabsTrigger>
            {isAdmin && (
              <TabsTrigger value="solicitudes" className="relative rounded-full">
                Solicitudes
                {solicitudes.length > 0 && (
                  <span className="ml-2 inline-flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground">
                    {solicitudes.length}
                  </span>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          {/* Sección 1: Avisos Generales */}
          <TabsContent value="avisos" className="mt-4 space-y-4">
            {isAdmin && (
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant={showForm ? "ghost" : "outline"}
                  onClick={() => setShowForm(!showForm)}
                  className="rounded-full gap-1.5"
                >
                  <Plus className="size-4" />
                  {showForm ? "Cancelar" : "Nuevo Aviso"}
                </Button>
              </div>
            )}

            {showForm && (
              <form onSubmit={handleCreateAviso} className="space-y-3 rounded-2xl border p-4 bg-card/60">
                <Input
                  placeholder="Título del aviso..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
                <Textarea
                  placeholder="Escribe el mensaje para la comunidad..."
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={3}
                  required
                />
                <Button type="submit" disabled={busy} className="w-full rounded-full">
                  {busy ? "Publicando…" : "Publicar"}
                </Button>
              </form>
            )}

            <div className="max-h-[350px] space-y-3 overflow-y-auto pr-1">
              {avisos.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No hay avisos recientes.</p>
              ) : (
                avisos.map((aviso: any) => (
                  <div key={aviso.id} className="relative rounded-2xl border bg-card/40 p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-foreground">{aviso.title}</h4>
                      {isAdmin && (
                        <button
                          onClick={() => handleDeleteAviso(aviso.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">{aviso.content}</p>
                    <span className="text-[11px] text-muted-foreground block text-right">
                      {new Date(aviso.created_at).toLocaleDateString("es", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          {/* Sección 2: Solicitudes de ingreso (Solo Administradores) */}
          {isAdmin && (
            <TabsContent value="solicitudes" className="mt-4 space-y-3">
              <div className="max-h-[350px] space-y-3 overflow-y-auto pr-1">
                {solicitudes.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No hay solicitudes de ingreso pendientes.
                  </p>
                ) : (
                  solicitudes.map((sol: any) => (
                    <div key={sol.id} className="flex items-center justify-between rounded-2xl border bg-card/40 p-3 gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-sm truncate">
                          {sol.display_name || sol.username}
                          <span className="text-xs text-muted-foreground ml-1.5">@{sol.username}</span>
                        </p>
                        {sol.instagram_handle && (
                          <a
                            href={`https://instagram.com/${sol.instagram_handle}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-0.5"
                          >
                            @{sol.instagram_handle}
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-emerald-500 hover:text-emerald-400 hover:bg-emerald-500/10 rounded-full"
                          title="Aceptar"
                          onClick={() => handleApprove(sol.id)}
                        >
                          <CheckCircle2 className="size-5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8 text-rose-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-full"
                          title="Rechazar"
                          onClick={() => handleReject(sol.id)}
                        >
                          <XCircle className="size-5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </TabsContent>
          )}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
