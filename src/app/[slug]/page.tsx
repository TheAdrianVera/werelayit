import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { DriverRouteSheet } from "@/components/driver-route-sheet";
import { readPublishedRoute } from "@/lib/published-routes";
import type { DriverRoute } from "@/lib/route-types";

export const dynamic = "force-dynamic";

type DriverPageProps = {
  params: Promise<{ slug: string }>;
};

const loadRoute = cache(async function loadRoute(
  slug: string,
): Promise<{ error: string | null; route: DriverRoute | null }> {
  try {
    return { error: null, route: await readPublishedRoute(slug) };
  } catch (caught) {
    const error = caught instanceof Error ? caught.message : "Could not read routes.";
    return { error, route: null };
  }
});

export async function generateMetadata({ params }: DriverPageProps): Promise<Metadata> {
  const { slug } = await params;
  const { route } = await loadRoute(slug);
  return { title: route?.driverName || "Route" };
}

export default async function DriverPage({ params }: DriverPageProps) {
  const { slug } = await params;
  const { error, route } = await loadRoute(slug);

  if (error) {
    return (
      <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
          {error}
        </p>
      </main>
    );
  }

  if (!route) notFound();

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900">
      <main className="mx-auto flex h-dvh max-h-dvh w-full max-w-lg flex-col bg-white">
        <DriverRouteSheet route={route} />
      </main>
    </div>
  );
}
