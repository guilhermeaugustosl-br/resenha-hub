import type { ReactNode } from "react";
import { Alert } from "@/components/ui";

/**
 * Aviso para toda tela em que a pessoa deixa o e-mail e recebe uma mensagem de
 * volta: sem domínio próprio no envio, ela costuma cair no spam.
 * `children` entra antes, quando a tela ainda não disse que vai mandar e-mail.
 */
export function SpamNote({ children }: { children?: ReactNode }) {
  return (
    <Alert kind="info">
      {children} Se o e-mail não aparecer na caixa de entrada, dê uma olhada no spam.
    </Alert>
  );
}
