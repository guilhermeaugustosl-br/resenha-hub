import type { ReactNode } from "react";
import { Alert } from "@/components/ui";

/**
 * Aviso para toda tela em que a pessoa deixa o e-mail e recebe uma mensagem de
 * volta: sem domínio próprio no envio, quase tudo cai no spam.
 * `children` entra antes, quando a tela ainda não disse que vai mandar e-mail.
 */
export function SpamNote({ children }: { children?: ReactNode }) {
  return (
    <Alert kind="info">
      {children} <strong>Confira a caixa de spam:</strong> nosso e-mail quase sempre cai lá, e não na caixa de entrada.
    </Alert>
  );
}
