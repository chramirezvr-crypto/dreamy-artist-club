import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Flame, Gift, MessageSquare, Sparkles, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CoinIcon, UserAvatar } from "@/components/dreamy/brand";
import { getCoinMeta, useSettings } from "@/lib/branding";
import { cn } from "@/lib/utils";

type RankingType = "checkin" | "messages" | "activity";
type RankingPeriod = "weekly" | "monthly" | "all";

type RankingRow = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  score: number;
};

type CommunityInfo = {
  id: string;
  name?: string | null;
  coin_name_singular?: string | null;
  coin_name_plural?: string | null;
  coin_emoji?: string | null;
  coin_image_url?: string | null;
} | null;

const TABS: { id: RankingType; label: string; unit: string; icon: typeof Flame }[] = [
  { id: "checkin", label: "Check-in / Racha", unit: "días", icon: Flame },
  { id: "messages", label: "Mensajes", unit: "msj", icon: MessageSquare },
  { id: "activity", label: "Actividad", unit: "part.", icon: Sparkles },
];

const PERIODS: { id: RankingPeriod; label: string }[] = [
  { id: "weekly", label: "Semanal" },
  { id: "monthly", label: "Mensual" },
  { id: "all", label: "Histórico" },
];

export function RankingsView({
  community,
  canAwardCoins = false,
}: {
  community?: CommunityInfo;
  canAwardCoins?: boolean;
}) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const coinMeta = getCoinMeta(community, settings);

  const [type, setType] = useState<RankingType>("checkin");
  const [period, setPeriod] = useState<RankingPeriod>("weekly");
  const [awardTarget, setAwardTarget] = useState<RankingRow | null>(null);
  const [amount, setAmount] = useState("10");
  const [reason, setReason] = useState("");

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rankings", type, period],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_activity_rankings", {
        ranking_type: type,
        period,
        max_rows: 30,
      });
      if (error) throw error;
      return (data ?? []) as RankingRow[];
    },
  });

  const awardCoins = useMutation({
    mutationFn: async () => {
      if (!community?.id) throw new Error("Falta la comunidad activa");
      if (!awardTarget) throw new Error("Selecciona un miembro");
      const delta = Number.parseInt(amount, 10);
      if (!Number.isFinite(delta) || delta === 0) {
        throw new Error("Escribe una cantidad válida");
      }
      const { error } = await supabase.rpc("admin_adjust_coins", {
        target_community: community.id,
        target_user: awardTarget.user_id,
        delta,
        reason: reason.trim() || `Premio del ranking (${type} · ${period})`,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${coinMeta.plural} actualizados`);
      setAwardTarget(null);
      setAmount("10");
      setReason("");
      qc.invalidateQueries({ queryKey: ["community-balance"] });
      qc.invalidateQueries({ queryKey: ["currency-logs"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo premiar"),
  });

  const activeTab = TABS.find((t) => t.id === type)!;
  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Trophy className="size-5 text-primary" />
          Rankings
        </h2>

        <div className="inline-flex rounded-full border bg-card/70 p-1 text-xs">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={cn(
                "rounded-full px-3 py-1 font-medium transition-colors",
                period === p.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.id === type;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setType(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                active
                  ? "border-primary bg-primary/15 font-semibold text-primary"
                  : "bg-card/60 text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="rounded-2xl border bg-card/60 p-6 text-center text-sm text-muted-foreground">
          Cargando ranking…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border bg-card/60 p-6 text-center text-sm text-muted-foreground">
          Aún no hay actividad en este periodo.
        </div>
      ) : (
        <>
          {/* Podio Top 3 */}
          <div className="grid gap-3 sm:grid-cols-3">
            {top3.map((r, i) => {
              const name = r.display_name?.trim() || r.username;
              const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉";
              return (
                <div
                  key={r.user_id}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-2xl border bg-card/80 p-4 text-center backdrop-blur",
                    i === 0 && "border-primary/50 shadow-sm",
                  )}
                >
                  <span className="text-xl">{medal}</span>
                  <UserAvatar url={r.avatar_url} name={name} className="size-12" />
                  <div className="min-w-0 max-w-full">
                    <p className="truncate text-sm font-semibold">{name}</p>
                    <p className="truncate text-xs text-muted-foreground">@{r.username}</p>
                  </div>
                  <p className="text-sm font-bold text-primary">
                    {r.score} {activeTab.unit}
                  </p>
                  {canAwardCoins && community?.id && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2.5 text-xs"
                      onClick={() => setAwardTarget(r)}
                    >
                      <Gift className="size-3.5" />
                      Premiar
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Posiciones 4+ */}
          {rest.length > 0 && (
            <div className="divide-y rounded-2xl border bg-card/70 backdrop-blur">
              {rest.map((r, i) => {
                const name = r.display_name?.trim() || r.username;
                return (
                  <div
                    key={r.user_id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-6 text-center text-xs font-semibold text-muted-foreground">
                        #{i + 4}
                      </span>
                      <UserAvatar url={r.avatar_url} name={name} className="size-8" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{name}</p>
                        <p className="truncate text-xs text-muted-foreground">@{r.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        {r.score} {activeTab.unit}
                      </span>
                      {canAwardCoins && community?.id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setAwardTarget(r)}
                        >
                          <Gift className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modal para premiar con Coins de la comunidad (NO Ores) */}
      <Dialog open={Boolean(awardTarget)} onOpenChange={(o) => !o && setAwardTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CoinIcon community={community} />
              Premiar con {coinMeta.plural}
            </DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              awardCoins.mutate();
            }}
          >
            <p className="text-sm text-muted-foreground">
              Miembro: <span className="font-semibold text-foreground">@{awardTarget?.username}</span>
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="award-amount">Cantidad ({coinMeta.plural})</Label>
              <Input
                id="award-amount"
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="award-reason">Motivo</Label>
              <Input
                id="award-reason"
                placeholder="Ej. Top 1 semanal en actividad"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAwardTarget(null)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={awardCoins.isPending}>
                {awardCoins.isPending ? "Enviando…" : "Otorgar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
