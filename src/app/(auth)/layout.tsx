export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent/15 text-xl font-bold text-accent">L</div>
          <h1 className="text-2xl font-semibold tracking-tight">LifeOS</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
