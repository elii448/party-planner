import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-brand-text">404</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink">
        Page not found
      </h1>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">
        The page you are looking for does not exist, or it is a party you are not part
        of.
      </p>
      <Link
        href="/parties"
        className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-on-brand shadow-sm hover:bg-brand-hover"
      >
        Go to your parties
      </Link>
    </div>
  );
}
