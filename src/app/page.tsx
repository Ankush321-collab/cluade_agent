export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">PakkaPlan</h1>
      <p className="text-base text-zinc-600">
        Group planning where people answer &ldquo;yes, if&hellip;&rdquo; and plain
        code works out who is in.
      </p>
      <p className="text-sm text-zinc-500">
        Phase 0 setup is active. Health endpoint: <code>/api/health</code>.
      </p>
    </main>
  );
}
