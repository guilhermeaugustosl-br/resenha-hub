import { ViewTransition } from "react";
import { Surgir } from "@/components/surgir";

/**
 * Recria a cada troca de página, então a animação de entrada roda sempre. Onde o navegador sabe fazer, a página
 * antiga sai para a esquerda enquanto a nova chega da direita. O voltar é do `back-button.tsx`. CSS em `troca`.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="troca" exit="troca" default="none">
      <Surgir className="page-enter">{children}</Surgir>
    </ViewTransition>
  );
}
