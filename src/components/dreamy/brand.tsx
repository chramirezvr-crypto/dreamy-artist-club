import { getCoinMeta, getOreMeta, useSettings } from "@/lib/branding";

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

    return <img src={s.totem_image_url} alt="" aria-hidden className={cn("inline-block size-[1.1em] shrink-0 object-contain align-[-0.15em]", className)} />;
  return <span aria-hidden className={className}>{s?.totem_emoji || "🪬"}</span>;
}
