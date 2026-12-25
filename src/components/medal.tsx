import { Icon, type IconName } from "@/components/icons";

export type Metal = "bronze" | "prata" | "ouro";

/** Claro, médio e escuro de cada metal. */
const COR: Record<Metal | "apagada", [string, string, string]> = {
  bronze: ["#e6a878", "#a8683a", "#4f2c14"],
  prata: ["#f3ecdf", "#a89f90", "#4c463d"],
  ouro: ["#ffe09a", "#e89f1a", "#7a4c08"],
  apagada: ["#3a3229", "#241e18", "#17130f"],
};

/** Medalha de conquista: emblema de seis lados no metal, com um brilho rápido, uma vez, nas que já foram ganhas. */
export function Medal({ icon, metal, got }: { icon: IconName; metal: Metal; got: boolean }) {
  const cor = got ? metal : "apagada";
  const [claro, medio, escuro] = COR[cor];
  return (
    <span className="relative grid size-20 shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" aria-hidden className={`absolute inset-0 size-full overflow-visible ${got ? "drop-shadow-[0_6px_10px_rgb(0_0_0/0.6)]" : ""}`}>
        <linearGradient id={`medalha-${cor}`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={claro} />
          <stop offset=".5" stopColor={medio} />
          <stop offset="1" stopColor={escuro} />
        </linearGradient>
        <path d="M50 4 90 27v46L50 96 10 73V27Z" fill={`url(#medalha-${cor})`} stroke={escuro} strokeWidth="2" strokeLinejoin="round" />
        <path d="m50 15 30.5 17.5v35L50 85 19.5 67.5v-35Z" fill={got ? "#17110a" : "#120f0b"} stroke={escuro} strokeWidth="1.5" />
        <path d="m50 4 40 23-9.5 5.5L50 15 19.5 32.5 10 27Z" fill="#fff" opacity={got ? 0.22 : 0.05} />
      </svg>
      <span className="relative" style={{ color: got ? claro : "#8d8272" }}>
        <Icon name={icon} className="size-9" />
      </span>
      {got && (
        <span aria-hidden className="absolute inset-0 overflow-hidden [clip-path:polygon(50%_4%,90%_27%,90%_73%,50%_96%,10%_73%,10%_27%)]">
          <span className="brilho [animation-delay:120ms] [animation-duration:280ms] [--brilho:rgb(255_246_224/0.55)]" />
        </span>
      )}
    </span>
  );
}
