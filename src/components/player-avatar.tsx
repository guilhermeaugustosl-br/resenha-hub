/**
 * Foto do jogador (upload ou Steam). Sem foto: a inicial do nick, como antes.
 * O tamanho, a cor e o anel vêm de className (ex.: "size-8 bg-zinc-800 text-sm").
 */
export function PlayerAvatar({
  nickname,
  url,
  className = "size-8 bg-zinc-800 text-sm text-cream",
}: {
  nickname: string;
  url: string | null | undefined;
  className?: string;
}) {
  const base = "shrink-0 rounded-full";
  if (url)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`${base} object-cover ${className}`}
      />
    );
  return (
    <span aria-hidden className={`${base} flex items-center justify-center font-display font-bold ${className}`}>
      {nickname.slice(0, 1).toUpperCase()}
    </span>
  );
}
