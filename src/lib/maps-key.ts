import "server-only";

export function mapsApiKey(): string {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "Add GOOGLE_MAPS_API_KEY to .env.local, then restart the dev server. Enable Geocoding API and Routes API on a Google Cloud project with billing.",
    );
  }
  return key;
}
