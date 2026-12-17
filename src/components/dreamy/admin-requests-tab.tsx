import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/dreamy/brand";
import { cn } from "@/lib/utils";

type RequestProfile = {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  instagram_handle?: string | null;
  membership_status?: string | null;
};

export function AdminRequestsTab() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<"approved" | "rejected">("approved");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const { data: requests = [], isLoading } = useQuery({
    queryKey: ["admin-membership-requests", subTab],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, instagram_handle, membership_status")
        .eq("membership_status", subTab)
        .order("username", { ascending: true });
      if (error) throw error;
      return (data ?? []) as RequestProfile[];
    },
  });

  const purgeAccount = useMutation({
    mutationFn: async (targetUserId: string) => {
      // Intenta borrado completo (incluye auth.users vía Edge Function)
      const { error: fnError } = await supabase.functions.invoke("delete-user-completely", {
        body: { targetUserId },
      });

      if (fnError) {
        // Respaldo: limpia todas las tablas públicas si la Edge Function no está desplegada aún
        const { error: rpcErr } = await supabase.rpc("admin_purge_user_data", {
          target_user_id: targetUserId,
        });
        if (rpcErr) throw rpcErr;
      }
    },
    onSuccess: () => {
      toast.success("Cuenta y datos eliminados por completo. Ya puede registrarse de nuevo.");
      setConfirmingId(null);
      qc.invalidateQueries({ queryKey: ["admin-membership-requests"] });
      qc.invalidateQueries({ queryKey: ["community-members"] });
      qc.invalidateQueries({ queryKey: ["home-members"] });
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar la cuenta.");
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setSubTab("approved");
            setConfirmingId(null);
          }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
            subTab === "approved"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card/70 text-muted-foreground hover:text-foreground",
          )}
        >
          <CheckCircle2 className="size-4" />
          Aceptadas
        </button>

        <button
          type="button"
          onClick={() => {
            setSubTab("rejected");
            setConfirmingId(null);
          }}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
            subTab === "rejected"
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card/70 text-muted-foreground hover:text-foreground",
          )}
        >
          <XCircle className="size-4" />
          Rechazadas
        </button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando solicitudes…</p>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No hay solicitudes {subTab === "approved" ? "aceptadas" : "rechazadas"} en este listado.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((u) => {
            const label = u.display_name?.trim() || u.username;
            const isConfirming = confirmingId === u.id;

            return (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/70 p-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar url={u.avatar_url} name={label} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-semibold">{label}</p>
                      <Badge variant="secondary">
                        {subTab === "approved" ? "Aceptada" : "Rechazada"}
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">@{u.username}</p>
                  </div>
                </div>

                {!isConfirming ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => setConfirmingId(u.id)}
                    className="rounded-full"
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    Eliminar cuenta
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmingId(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={purgeAccount.isPending}
                      onClick={() => purgeAccount.mutate(u.id)}
                      className="rounded-full"
                    >
                      {purgeAccount.isPending ? "Borrando…" : "Confirmar borrado total"}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
