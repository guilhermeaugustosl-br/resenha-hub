/** Gráfico simples (SVG, sem biblioteca) da evolução do RP. */
const W = 440;
const H = 200;
const PAD = { top: 14, right: 10, bottom: 30, left: 40 };

export function RatingChart({ points }: { points: number[] }) {
  if (points.length < 2)
    return (
      <p className="py-6 text-center text-sm text-zinc-300">
        O gráfico aparece depois da primeira partida encerrada.
      </p>
    );
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * iw;
  const y = (v: number) => PAD.top + (1 - (v - min) / span) * ih;
  const line = points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `${PAD.left},${PAD.top + ih} ${line} ${PAD.left + iw},${PAD.top + ih}`;
  const last = points[points.length - 1];
  const label = (v: number) => String(Math.round(v));
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label={`RP foi de ${label(points[0])} para ${label(last)} em ${points.length - 1} partidas`}
    >
      <defs>
        <linearGradient id="rating-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-amber-500)" stopOpacity="0.2" />
          <stop offset="100%" stopColor="var(--color-amber-500)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1={PAD.left} x2={PAD.left + iw} y1={y(max)} y2={y(max)} stroke="var(--color-zinc-700)" />
      <line x1={PAD.left} x2={PAD.left + iw} y1={y(min)} y2={y(min)} stroke="var(--color-zinc-700)" />
      <text x={PAD.left - 8} y={y(max) + 4} textAnchor="end" fontSize="13" fill="var(--color-zinc-400)">
        {label(max)}
      </text>
      {max !== min && (
        <text x={PAD.left - 8} y={y(min) + 4} textAnchor="end" fontSize="13" fill="var(--color-zinc-400)">
          {label(min)}
        </text>
      )}
      <polygon points={area} fill="url(#rating-fill)" className="surge" />
      {/* pathLength 1: o traço se desenha sem precisar medir a linha. */}
      <polyline points={line} pathLength={1} className="traca" fill="none" stroke="var(--color-amber-500)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((v, i) => (
        <circle key={i} className="chega origin-center [transform-box:fill-box]" style={{ animationDelay: `${Math.round((i / (points.length - 1)) * 520)}ms` }} cx={x(i)} cy={y(v)} r={i === points.length - 1 ? 6 : 3.5} fill={i === points.length - 1 ? "var(--color-amber-300)" : "var(--color-amber-500)"} />
      ))}
      <text x={PAD.left} y={H - 6} fontSize="13" fill="var(--color-zinc-400)">
        início
      </text>
      <text x={PAD.left + iw} y={H - 6} textAnchor="end" fontSize="13" fill="var(--color-zinc-400)">
        agora, {label(last)}
      </text>
    </svg>
  );
}
