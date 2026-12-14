"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { safeNext } from "@/lib/safe-next";
import { Button, Field, Input } from "./ui";
import { setPrefCookie, useLang, useT } from "./providers";

function LangSwitch() {
  const lang = useLang();
  return (
    <button
      type="button"
      className="mx-auto mt-6 block text-xs text-faint hover:text-fg"
      onClick={() => {
        setPrefCookie("lifeos_lang", lang === "ar" ? "en" : "ar");
        window.location.reload();
      }}
    >
      {lang === "ar" ? "English" : "العربية"}
    </button>
  );
}

function Box({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-line bg-surface-1 p-6">{children}</div>;
}

function Msg({ tone, children }: { tone: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p role="alert" dir="auto" className={`rounded-lg px-3 py-2 text-sm ${tone === "error" ? "bg-danger/10 text-danger" : "bg-success/10 text-success"}`}>
      {children}
    </p>
  );
}

const origin = () => window.location.origin;

export function LoginForm() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [err, setErr] = useState<string | null>(params.get("error") ? t("auth.linkInvalid") : null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLoading(true);
    setErr(null);
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email: String(f.get("email")).trim(), password: String(f.get("password")) });
    setLoading(false);
    if (error) return setErr(error.message === "Invalid login credentials" ? t("auth.invalid") : error.message);
    router.replace(safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <>
      <Box>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("auth.login")}</h2>
          {err && <Msg tone="error">{err}</Msg>}
          <Field label={t("auth.email")}>
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label={t("auth.password")}>
            <Input name="password" type="password" autoComplete="current-password" required />
          </Field>
          <Button variant="primary" loading={loading} type="submit">
            {t("auth.login")}
          </Button>
          <div className="flex justify-between text-sm">
            <Link href="/forgot-password" className="text-muted hover:text-fg">
              {t("auth.forgot")}
            </Link>
            <Link href="/signup" className="text-accent hover:underline">
              {t("auth.signup")}
            </Link>
          </div>
        </form>
      </Box>
      <LangSwitch />
    </>
  );
}

export function SignupForm() {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password.length < 8) return setErr(t("auth.passwordRule"));
    setLoading(true);
    setErr(null);
    const { data, error } = await supabaseBrowser().auth.signUp({
      email: String(f.get("email")).trim(),
      password,
      options: {
        data: { display_name: String(f.get("name") ?? "").trim() },
        emailRedirectTo: `${origin()}/auth/callback?next=/onboarding`,
      },
    });
    setLoading(false);
    if (error) return setErr(error.message);
    if (data.session) {
      router.replace("/onboarding");
      router.refresh();
    } else setSent(true);
  }

  return (
    <>
      <Box>
        {sent ? (
          <Msg tone="ok">{t("auth.checkEmail")}</Msg>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">{t("auth.signup")}</h2>
            {err && <Msg tone="error">{err}</Msg>}
            <Field label={t("auth.displayName")}>
              <Input name="name" autoComplete="name" maxLength={80} />
            </Field>
            <Field label={t("auth.email")}>
              <Input name="email" type="email" autoComplete="email" required />
            </Field>
            <Field label={t("auth.password")} hint={t("auth.passwordRule")}>
              <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
            </Field>
            <Button variant="primary" loading={loading} type="submit">
              {t("auth.signup")}
            </Button>
          </form>
        )}
        <p className="mt-4 text-center text-sm text-muted">
          {t("auth.haveAccount")}{" "}
          <Link href="/login" className="text-accent hover:underline">
            {t("auth.login")}
          </Link>
        </p>
      </Box>
      <LangSwitch />
    </>
  );
}

export function ForgotForm() {
  const t = useT();
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLoading(true);
    setErr(null);
    const { error } = await supabaseBrowser().auth.resetPasswordForEmail(String(f.get("email")).trim(), {
      redirectTo: `${origin()}/auth/callback?next=/auth/reset-password`,
    });
    setLoading(false);
    // Same message whether or not the account exists (no account enumeration).
    if (error && error.status !== 400) return setErr(error.message);
    setDone(true);
  }

  return (
    <Box>
      {done ? (
        <Msg tone="ok">{t("auth.resetSent")}</Msg>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{t("auth.forgot")}</h2>
          {err && <Msg tone="error">{err}</Msg>}
          <Field label={t("auth.email")}>
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Button variant="primary" loading={loading} type="submit">
            {t("auth.sendReset")}
          </Button>
        </form>
      )}
      <Link href="/login" className="mt-4 block text-center text-sm text-muted hover:text-fg">
        {t("auth.login")}
      </Link>
    </Box>
  );
}

export function ResetPasswordForm() {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    if (password.length < 8) return setErr(t("auth.passwordRule"));
    setLoading(true);
    const { error } = await supabaseBrowser().auth.updateUser({ password });
    setLoading(false);
    if (error) return setErr(error.message);
    router.replace("/");
    router.refresh();
  }

  return (
    <Box>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{t("auth.setNewPassword")}</h2>
        {err && <Msg tone="error">{err}</Msg>}
        <Field label={t("auth.newPassword")} hint={t("auth.passwordRule")}>
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <Button variant="primary" loading={loading} type="submit">
          {t("common.save")}
        </Button>
      </form>
    </Box>
  );
}
