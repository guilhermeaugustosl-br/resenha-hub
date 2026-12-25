import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NewPasswordForm } from "./new-password-form";

export const metadata = { title: "Nova senha · RESENHA HUB" };

export default async function NewPasswordPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/esqueci-senha?erro=link");
  return (
    <div className="mx-auto max-w-md">
      <Card as="h1" title="Criar senha nova">
        <NewPasswordForm />
      </Card>
    </div>
  );
}
