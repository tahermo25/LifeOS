import { getPrefs } from "@/lib/i18n/server";
import { StartDemoButton } from "@/components/demo";
import { translate } from "@/lib/i18n/dict";

export const metadata = { title: "Setup" };

// Shown (via proxy.ts) only while NEXT_PUBLIC_SUPABASE_URL / _PUBLISHABLE_KEY are missing.
export default async function SetupPage() {
  const { lang } = await getPrefs();
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-line bg-surface-1 p-6">
        <h1 className="text-lg font-semibold">{translate(lang, "setup.title")}</h1>
        <p className="mt-2 text-sm text-muted">{translate(lang, "setup.body")}</p>
        <ol dir="ltr" className="mt-5 space-y-3 text-left text-sm">
          <li>
            1. Create <code className="rounded bg-surface-2 px-1">lifeos/.env.local</code> with:
            <pre className="mt-2 overflow-x-auto rounded-lg bg-surface-2 p-3 text-xs">
              {"NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_..."}
            </pre>
          </li>
          <li>2. Run the 4 SQL files in supabase/migrations/ (in order) in the Supabase SQL Editor.</li>
          <li>3. Stop and restart the dev server (npm run dev).</li>
        </ol>
        <div className="mt-6 border-t border-line pt-5">
          <StartDemoButton />
          <p className="mt-2 text-xs text-faint">{translate(lang, "demo.note")}</p>
        </div>
      </div>
    </main>
  );
}
