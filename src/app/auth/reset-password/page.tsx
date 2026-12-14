import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/auth-forms";
import { supabaseServer } from "@/lib/supabase/server";

export default async function Page() {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?error=link");
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <ResetPasswordForm />
      </div>
    </main>
  );
}
