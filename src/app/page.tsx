import { cookies } from "next/headers";
import { Dashboard } from "@/components/dashboard";
import { PasswordGate } from "@/components/password-gate";
import { getDetailRecipients, type DetailRecipient } from "@/lib/detail";
import type { Driver } from "@/lib/driver";
import { listDrivers } from "@/lib/drivers";
import { SITE_AUTH_COOKIE, isSiteAuthed } from "@/lib/site-auth";

export const dynamic = "force-dynamic";

function sheetUrlFromEnv(): string | null {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID?.trim();
  if (!spreadsheetId || /^\d+$/.test(spreadsheetId)) return null;
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
}

export default async function Home() {
  const cookieStore = await cookies();
  if (!isSiteAuthed(cookieStore.get(SITE_AUTH_COOKIE)?.value)) {
    return (
      <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
        <PasswordGate />
      </main>
    );
  }

  let recipients: DetailRecipient[] = [];
  let drivers: Driver[] = [];
  let error: string | null = null;
  let driverError: string | null = null;
  const sheetUrl = sheetUrlFromEnv();

  try {
    recipients = await getDetailRecipients();
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not read the sheet.";
  }

  try {
    drivers = await listDrivers();
  } catch (caught) {
    driverError =
      caught instanceof Error ? caught.message : "Could not read drivers.";
  }

  if (error) {
    return (
      <main className="min-h-screen bg-zinc-50 px-4 py-6 text-zinc-900">
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
          {error}
        </p>
      </main>
    );
  }

  return (
    <Dashboard
      recipients={recipients}
      sheetUrl={sheetUrl}
      drivers={drivers}
      driverError={driverError}
    />
  );
}
