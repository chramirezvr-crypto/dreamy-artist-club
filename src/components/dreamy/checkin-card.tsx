import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, Flame } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { OreIcon } from "@/components/dreamy/brand";
import { useMe } from "@/lib/session";

type CheckinResult = {
  already_checked_in: boolean;
  streak: number;
  ores_awarded: number;
  ores_balance: number;
};

export function CheckinCard({ communityId }: { communityId?: string | null }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const todayUtc = new Date().toISOString().slice(0, 10);

  const { data: latest } = useQuery({
    queryKey: ["my-latest-checkin", me?.id],
    enabled: Boolean(me?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("daily_checkins")
        .select("checkin_date, streak, ores_awarded")
        .eq("user_id", me!.id)
        .order("checkin_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as { checkin_date: string; streak: number; ores_awarded: number } | null;
    },
  });

  const checkedToday = latest?.checkin_date === todayUtc;
  const streak = latest?.streak ?? 0;

  const doCheckin = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("perform_daily_checkin", {
        target_community: communityId ?? null,
      });
      if (error) throw error;
      return data as CheckinResult;
    },
    onSuccess: (res) => {
      if (res.already_checked_in) {
        toast.info("Ya hiciste tu check-in de hoy");
      } else {
        toast.success(`+${res.ores_awarded} Ores · Racha de ${res.streak} días`);
      }
      qc.invalidateQueries({ queryKey: ["my-latest-checkin"] });
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["rankings"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "No se pudo completar el check-in"),
  });

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card/70 p-4 backdrop-blur">
      <div className="flex items-center gap-3">
        <div className="grid size-11 place-items-center rounded-xl bg-primary/15 text-primary">
          <Flame className="size-5" />
        </div>
        <div>
          <p className="text-sm font-semibold">Check-in diario</p>
          <p className="text-xs text-muted-foreground">
            {checkedToday
              ? `Completado hoy · Racha de ${streak} ${streak === 1 ? "día" : "días"}`
              : streak > 0
                ? `Racha actual: ${streak} ${streak === 1 ? "día" : "días"} · Bonus cada 7 y 30 días`
                : "Empieza tu racha y gana Ores automáticamente"}
          </p>
        </div>
      </div>

      <Button
        size="sm"
        disabled={checkedToday || doCheckin.isPending}
        onClick={() => doCheckin.mutate()}
        className="gap-1.5"
      >
        <CalendarCheck2 className="size-4" />
        {checkedToday ? (
          "Hecho hoy"
        ) : (
          <span className="inline-flex items-center gap-1">
            {doCheckin.isPending ? "Guardando…" : "Reclamar +2"}
            <OreIcon />
          </span>
        )}
      </Button>
    </section>
  );
}
