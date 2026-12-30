import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { getCoinMeta, getOreMeta, useSettings } from "@/lib/branding";

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  const { data: s } = useSettings();
  return (
    <span
      className={cn(
        "inline-flex items-center font-display font-bold",
        compact ? "gap-1.5 text-base" : "gap-2 text-xl",
        className,
      )}
    >
      {s?.logo_url ? (
        <img
          src={s.logo_url}
          alt=""
          className={cn(
            "shrink-0 rounded-full object-cover shadow-glow",
            compact ? "size-7" : "size-8",
          )}
        />
      ) : (
        <span
          className={cn(
            "grid shrink-0 place-items-center rounded-full bg-dream text-primary-foreground shadow-glow",
            compact ? "size-7" : "size-8",
          )}
        >
          <Sparkles className={compact ? "size-3.5" : "size-4"} />
        </span>
      )}
      <span className="truncate">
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

type CommunityCoinFields = {
  coin_name_singular?: string | null;
  coin_name_plural?: string | null;
  coin_emoji?: string | null;
  coin_image_url?: string | null;
} | null;

export function OreIcon({ className }: { className?: string }) {
  const { data: s } = useSettings();
  const meta = getOreMeta(s);
  if (meta.imageUrl) {
    return (
      <img
        src={meta.imageUrl}
        alt=""
        aria-hidden
        className={cn("inline-block size-[1.1em] shrink-0 object-contain align-[-0.15em]", className)}
      />
    );
  }
  return <span aria-hidden className={className}>{meta.emoji}</span>;
}

export function Ores({ value, className }: { value: number; className?: string }) {
  const { data: s } = useSettings();
  const meta = getOreMeta(s);
  return (
    <span
      title={value === 1 ? meta.singular : meta.plural}
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-0.5 text-sm font-semibold text-primary",
        className,
      )}
    >
      <OreIcon />
      {value}
    </span>
  );
}

export function CoinIcon({
  community,
  className,
}: {
  community?: CommunityCoinFields;
  className?: string;
}) {
  const { data: s } = useSettings();
  const meta = getCoinMeta(community, s);
  if (meta.imageUrl) {
    return (
      <img
        src={meta.imageUrl}
        alt=""
        aria-hidden
        className={cn("inline-block size-[1.1em] shrink-0 object-contain align-[-0.15em]", className)}
      />
    );
  }
  return <span aria-hidden className={className}>{meta.emoji}</span>;
}

export function Coins({
  value,
  community,
  className,
}: {
  value: number;
  community?: CommunityCoinFields;
  className?: string;
}) {
  const { data: s } = useSettings();
  const meta = getCoinMeta(community, s);
  return (
    <span
      title={value === 1 ? meta.singular : meta.plural}
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-accent/15 px-2.5 py-0.5 text-sm font-semibold text-accent",
        className,
      )}
    >
      <CoinIcon community={community} />
      {value}
    </span>
  );
}
