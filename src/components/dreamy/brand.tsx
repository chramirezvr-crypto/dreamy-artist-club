import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSettings } from "@/lib/branding";

export function Logo({ className }: { className?: string }) {
  const { data: s } = useSettings();
  return (
    <span className={cn("inline-flex items-center gap-2 font-display text-xl font-bold", className)}>
      {s?.logo_url ? (
        <img src={s.logo_url} alt="" className="size-8 shrink-0 rounded-full object-cover shadow-glow" />
      ) : (
        <span className="grid size-8 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow">
          <Sparkles className="size-4" />
        </span>
      )}
      <span>
        Dreamy <span className="italic text-primary">&amp;</span> Artist
      </span>
    </span>
  );
}

export function Totems({ value, className }: { value: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-sm font-semibold text-accent",
        className,
      )}
    >
      <TotemIcon />
      {value}
    </span>
  );
}

export function UserAvatar({
  url,
  name,
  className,
}: {
  url: string | null;
  name: string;
  className?: string;
}) {
  return url ? (
    <img src={url} alt={name} className={cn("size-10 shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full bg-dream font-display font-bold uppercase text-primary-foreground",
        className,
      )}
    >
      {name.slice(0, 1)}
    </span>
  );
}

/** The community's totem icon: an uploaded image or an emoji chosen by admins. */
export function TotemIcon({ className }: { className?: string }) {
  const { data: s } = useSettings();
  if (s?.totem_image_url)
    return <img src={s.totem_image_url} alt="" aria-hidden className={cn("inline-block size-[1.1em] shrink-0 object-contain align-[-0.15em]", className)} />;
  return <span aria-hidden className={className}>{s?.totem_emoji || "🪬"}</span>;
}
