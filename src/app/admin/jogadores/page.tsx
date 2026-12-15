import { redirect } from "next/navigation";

/** Endereço antigo: a lista de jogadores virou a aba Usuários do Gerenciamento interno. */
export default function OldPlayersPage() {
  redirect("/admin/usuarios");
}
