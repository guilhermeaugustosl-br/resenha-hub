import Image from "next/image";
import letras from "@/assets/rogue/letras.svg";
import mascote from "@/assets/rogue/mascote.webp";
import resenha from "@/assets/rogue/resenha-cs2.svg";
import zero from "@/assets/rogue/zero.svg";

/** O que cada letra da tag quer dizer. */
export const VALORES = [
  ["R", "Resenha"],
  ["Ø", "Zerø toxicidade"],
  ["G", "Good game"],
  ["U", "União"],
  ["E", "Entretenimento"],
] as const;

/** O cartaz da comunidade: o boneco do café na mira, com a tag RØGUE e o "Resenha CS2" em pincel. A largura vem de fora. */
export function CartazRogue({ sizes, className = "" }: { sizes: string; className?: string }) {
  const letreiro = "absolute inset-x-[0.7%] top-[56.2%] h-auto w-[98.6%] drop-shadow-[0_3px_10px_rgb(0_0_0/0.85)]";
  return (
    <div role="img" aria-label="RØGUE, Resenha CS2: o boneco de máscara de gás tomando um cafezinho" className={`relative aspect-[740/712] ${className}`}>
      <svg aria-hidden viewBox="0 0 740 712" fill="none" className="cartaz-mira absolute inset-0 size-full overflow-visible text-amber-500">
        <defs>
          <radialGradient id="rogue-luz">
            <stop offset="0" stopColor="#d9cdb8" stopOpacity="0.5" />
            <stop offset="0.6" stopColor="#8d8271" stopOpacity="0.24" />
            <stop offset="1" stopColor="#0b0907" stopOpacity="0" />
          </radialGradient>
          {/* A mira some antes do letreiro, como no cartaz. */}
          <linearGradient id="rogue-some" gradientUnits="userSpaceOnUse" x1="0" y1="330" x2="0" y2="412">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id="rogue-mira" maskUnits="userSpaceOnUse" x="0" y="-40" width="740" height="500">
            <path d="M0-40h740v500H0z" fill="url(#rogue-some)" />
          </mask>
        </defs>
        <circle cx="360" cy="266" r="330" fill="url(#rogue-luz)" />
        <g stroke="currentColor" mask="url(#rogue-mira)">
          <circle cx="360" cy="266" r="258" strokeWidth="15" pathLength="360" strokeDasharray="42 3" strokeDashoffset="-1.5" />
          <circle cx="360" cy="266" r="284" strokeWidth="1.5" pathLength="360" strokeDasharray="70 20" opacity="0.6" />
          <path d="M76 266h50M594 266h50M160 66l28 28M560 66l-28 28" strokeWidth="2" opacity="0.7" />
        </g>
      </svg>
      <Image src={mascote} alt="" priority sizes={sizes} className="cartaz-boneco sobe absolute inset-x-0 top-0 h-auto w-full" />
      <Image src={letras} alt="" priority className={letreiro} />
      <Image src={zero} alt="" priority className={`carimbo ${letreiro}`} />
      <Image src={resenha} alt="" priority className={letreiro} />
    </div>
  );
}
