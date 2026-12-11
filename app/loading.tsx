export default function Loading() {
  return (
    <main
      className="mx-auto max-w-5xl px-8 py-24"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading page content…</span>
      <div className="animate-pulse space-y-4">
        <div className="h-4 w-32 rounded bg-zinc-800" />
        <div className="h-10 w-2/3 rounded bg-zinc-800" />
        <div className="h-4 w-1/2 rounded bg-zinc-800" />
        <div className="grid gap-4 pt-8 md:grid-cols-2">
          <div className="h-32 rounded-xl bg-zinc-900" />
          <div className="h-32 rounded-xl bg-zinc-900" />
          <div className="h-32 rounded-xl bg-zinc-900" />
          <div className="h-32 rounded-xl bg-zinc-900" />
        </div>
      </div>
    </main>
  );
}
