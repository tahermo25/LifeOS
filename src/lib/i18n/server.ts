import "server-only";
import { cookies } from "next/headers";
import type { Lang } from "./dict";

export async function getPrefs(): Promise<{ lang: Lang; theme: "dark" | "light" | "system" }> {
  const c = await cookies();
  const lang = c.get("lifeos_lang")?.value === "en" ? "en" : "ar";
  const th = c.get("lifeos_theme")?.value;
  const theme = th === "light" || th === "system" ? th : "dark";
  return { lang, theme };
}
