import type { DriverRoute } from "@/lib/route-types";

const RESERVED_SLUGS = new Set(["api", "people"]);

export function driverSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "driver";
}

export function assignDriverSlugs(routes: Omit<DriverRoute, "slug">[]): DriverRoute[] {
  const used = new Set<string>();
  return routes.map((route) => {
    let base = driverSlug(route.driverName);
    if (RESERVED_SLUGS.has(base)) base = `${base}-route`;
    let slug = base;
    let suffix = 2;
    while (used.has(slug)) {
      slug = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(slug);
    return { ...route, slug };
  });
}
