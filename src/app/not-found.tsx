import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <p className="text-sm font-semibold text-indigo-600">404</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
        Page not found
      </h1>
      <p className="mt-1 max-w-sm text-sm text-slate-600">
        The page you are looking for does not exist, or it is a party you are not part
        of.
      </p>
      <Link
        href="/parties"
        className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
      >
        Go to your parties
      </Link>
    </div>
  );
}
