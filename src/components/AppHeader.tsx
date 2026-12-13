import Link from "next/link";

export function AppHeader({
  badge,
}: {
  badge?: string;
}) {
  return (
    <header className="w-full border-b border-[#e5e3dc] bg-white/85 backdrop-blur-sm">
      <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-[#14171a] transition hover:opacity-80"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0f5132] text-xs font-semibold tracking-tight text-white shadow-xs"
          >
            P
          </span>
          <span className="text-[15px] font-semibold tracking-tight">
            PakkaPlan
          </span>
        </Link>

        {badge ? (
          <span className="truncate rounded-full border border-[#e5e3dc] bg-[#f7f6f2] px-2.5 py-1 text-[11px] font-medium text-[#535b62]">
            {badge}
          </span>
        ) : null}
      </div>
    </header>
  );
}
