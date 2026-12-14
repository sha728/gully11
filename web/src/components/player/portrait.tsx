import type { PlayerProfile } from "@/lib/api";

const COMMONS = "https://commons.wikimedia.org/wiki/";

/** A freely licensed photo from Wikimedia Commons, loaded from Commons (never
 * copied here), with the author and licence its terms ask for. */
export function Portrait({ portrait, name }: { portrait: NonNullable<PlayerProfile["portrait"]>; name: string }) {
  const file = portrait.file.replace(/ /g, "_");
  const src = `${COMMONS}Special:FilePath/${encodeURIComponent(file)}?width=320`;
  const credit = `Photo: ${portrait.author}, ${portrait.licence}, via Wikimedia Commons`;
  return (
    <figure className="w-24 shrink-0 sm:w-32">
      {/* Same frame for every player: 4:5, head at the top, a touch of the page's warmth;
          the signal rule ties it to the title's seam. */}
      <div className="relative aspect-[4/5] overflow-hidden border border-b-2 border-b-signal bg-muted">
        {/* Commons serves a resized thumbnail; next/image would copy it through this server. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} width={320} height={400} loading="eager" decoding="async"
          referrerPolicy="no-referrer" className="size-full object-cover object-[50%_20%] contrast-[1.04] saturate-[0.88]" />
      </div>
      <figcaption className="mt-1 line-clamp-2 font-mono text-[9px] leading-snug text-muted-foreground" title={credit}>
        <a href={`${COMMONS}File:${encodeURIComponent(file)}`} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
          {portrait.author}
        </a>
        {" · "}
        {portrait.licence_url ? (
          <a href={portrait.licence_url} target="_blank" rel="noopener noreferrer license" className="hover:text-foreground">{portrait.licence}</a>
        ) : portrait.licence}
      </figcaption>
    </figure>
  );
}
