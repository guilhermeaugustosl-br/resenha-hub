import { faceitLevelHex } from "@/lib/external-ranks";

type Props = { level: number; size?: number; className?: string };

/**
 * Ícone do level da Faceit no mesmo jeito do site deles: bolinha escura,
 * anel em forma de velocímetro que enche conforme o level (1 a 10) e o
 * número no meio, tudo na cor da faixa.
 */
export function FaceitLevel({ level, size = 40, className }: Props) {
  const lv = Math.min(10, Math.max(1, Math.round(level)));
  const color = faceitLevelHex(lv);
  // pathLength=100: o anel ocupa 75 (abertura embaixo) e enche 7,5 por level.
  const ring = { cx: 20, cy: 20, r: 16.5, fill: "none", strokeWidth: 3, pathLength: 100, transform: "rotate(135 20 20)" };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={`Level ${lv} na Faceit`}
      className={className}
    >
      <title>{`Level ${lv} na Faceit`}</title>
      <circle cx={20} cy={20} r={19.5} fill="#1C1C20" />
      <circle cx={20} cy={20} r={14} fill={color} fillOpacity={0.14} />
      <circle {...ring} stroke="#3A3A40" strokeDasharray="75 100" />
      <circle {...ring} stroke={color} strokeDasharray={`${lv * 7.5} 100`} strokeLinecap="round" />
      <text
        x="20"
        y="20"
        dy="0.36em"
        textAnchor="middle"
        fill={color}
        fontSize={lv === 10 ? 14 : 17}
        fontWeight={800}
        style={{ fontFamily: "var(--font-display), system-ui, sans-serif" }}
      >
        {lv}
      </text>
    </svg>
  );
}
