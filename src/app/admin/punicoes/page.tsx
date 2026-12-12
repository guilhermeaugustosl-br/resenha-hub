import { redirect } from "next/navigation";

/** Endereço antigo: as punições viraram o Nível de Comprometimento. */
export default function OldPenaltiesPage() {
  redirect("/admin/comprometimento");
}
