/** Gráfico simples (SVG, sem biblioteca) da evolução do rating. */
const W = 320;
const H = 110;
const PAD = { top: 10, right: 8, bottom: 18, left: 30 };

export function RatingChart({ points }: { points: number[] }) {
  if (points.length < 2)
    return (
      <p className="py-6 text-center text-sm text-zinc-500">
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
  const up = last >= points[0];
  const label = (v: number) => v.toFixed(1).replace(".", ",");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Rating foi de ${label(points[0])} para ${label(last)} em ${points.length - 1} partidas`}
    >
      <defs>
        <linearGradient id="rating-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--color-amber-500)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--color-amber-500)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1={PAD.left} x2={PAD.left + iw} y1={y(max)} y2={y(max)} stroke="var(--color-zinc-800)" strokeDasharray="3 3" />
      <line x1={PAD.left} x2={PAD.left + iw} y1={y(min)} y2={y(min)} stroke="var(--color-zinc-800)" strokeDasharray="3 3" />
      <text x={PAD.left - 4} y={y(max) + 3} textAnchor="end" fontSize="9" fill="var(--color-zinc-500)">
        {label(max)}
      </text>
      {max !== min && (
        <text x={PAD.left - 4} y={y(min) + 3} textAnchor="end" fontSize="9" fill="var(--color-zinc-500)">
          {label(min)}
        </text>
      )}
      <polygon points={area} fill="url(#rating-fill)" />
      <polyline points={line} fill="none" stroke="var(--color-amber-500)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      {points.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r={i === points.length - 1 ? 3.5 : 2} fill={i === points.length - 1 ? (up ? "var(--color-emerald-400)" : "var(--color-red-400)") : "var(--color-amber-500)"} />
      ))}
      <text x={PAD.left} y={H - 4} fontSize="9" fill="var(--color-zinc-500)">
        início
      </text>
      <text x={PAD.left + iw} y={H - 4} textAnchor="end" fontSize="9" fill="var(--color-zinc-500)">
        agora
      </text>
    </svg>
  );
}
