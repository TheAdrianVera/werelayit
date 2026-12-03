import Link from "next/link";

export default function DriverRouteNotFound() {
  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-10 text-zinc-900">
      <div className="mx-auto max-w-lg rounded-2xl border border-zinc-200 bg-white px-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">No route for this driver.</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          This driver is not on the latest route build.
        </p>
        <Link href="/" className="mt-4 inline-block text-sm font-medium text-zinc-900 underline">
          Back to the planner
        </Link>
      </div>
    </main>
  );
}
