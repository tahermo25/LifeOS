"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveState = "idle" | "saving" | "saved" | "error" | "offline";
type Job = () => Promise<void>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Auto-save queue.
 *  - Per-key serialisation: a newer save for the same key never races an
 *    older one (latest value always wins).
 *  - Debounce via schedule(); immediate via run().
 *  - Retries with backoff; failed jobs are re-run when the browser comes
 *    back online. flush() runs everything pending now (used on page hide).
 */
export function useSaver() {
  const [state, setState] = useState<SaveState>("idle");
  const inflight = useRef(new Map<string, Promise<void>>());
  const queued = useRef(new Map<string, Job>());
  const debounced = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; job: Job }>());
  const failed = useRef(new Map<string, Job>());
  const active = useRef(0);

  const settle = useCallback(() => {
    if (active.current > 0 || debounced.current.size > 0) return;
    if (failed.current.size > 0) setState(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "error");
    else setState("saved");
  }, []);

  const run = useCallback(
    (key: string, job: Job): Promise<void> => {
      const exec = async (k: string, j: Job): Promise<void> => {
        if (inflight.current.has(k)) {
          queued.current.set(k, j);
          return;
        }
        active.current += 1;
        setState("saving");
        const p = (async () => {
          for (let attempt = 0; ; attempt++) {
            try {
              await j();
              failed.current.delete(k);
              return;
            } catch {
              if (attempt >= 3 || (typeof navigator !== "undefined" && !navigator.onLine)) {
                failed.current.set(k, j);
                return;
              }
              await sleep(800 * 2 ** attempt);
            }
          }
        })();
        inflight.current.set(k, p);
        await p;
        inflight.current.delete(k);
        active.current -= 1;
        const next = queued.current.get(k);
        if (next) {
          queued.current.delete(k);
          return exec(k, next);
        }
        settle();
      };
      return exec(key, job);
    },
    [settle],
  );

  const schedule = useCallback(
    (key: string, job: Job, delay = 700) => {
      const prev = debounced.current.get(key);
      if (prev) clearTimeout(prev.timer);
      setState("saving");
      const timer = setTimeout(() => {
        debounced.current.delete(key);
        void run(key, job);
      }, delay);
      debounced.current.set(key, { timer, job });
    },
    [run],
  );

  const flush = useCallback(() => {
    for (const [key, { timer, job }] of debounced.current) {
      clearTimeout(timer);
      debounced.current.delete(key);
      void run(key, job);
    }
  }, [run]);

  const hasPending = useCallback(() => active.current > 0 || debounced.current.size > 0 || failed.current.size > 0, []);

  useEffect(() => {
    const online = () => {
      for (const [key, job] of failed.current) void run(key, job);
    };
    const offline = () => setState("offline");
    const hide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const beforeUnload = (e: BeforeUnloadEvent) => {
      flush();
      if (hasPending()) e.preventDefault();
    };
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [run, flush, hasPending]);

  // Flush on unmount (e.g. navigating to another page).
  useEffect(() => () => flush(), [flush]);

  return { state, run, schedule, flush, hasPending };
}
