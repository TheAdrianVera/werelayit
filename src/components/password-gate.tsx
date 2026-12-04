"use client";

import { useActionState } from "react";
import { unlockSite, type UnlockState } from "@/app/unlock/actions";

const initialState: UnlockState = { error: null };

export function PasswordGate() {
  const [state, action, pending] = useActionState(unlockSite, initialState);

  return (
    <form
      action={action}
      className="relative mx-auto w-full max-w-sm overflow-hidden rounded-xl border border-zinc-200 bg-white px-4 py-5"
    >
      <h1 className="text-lg font-semibold tracking-tight">Community Food Delivery</h1>
      <p className="mt-1 text-sm leading-6 text-zinc-600">
        Enter the password to open the planner.
      </p>
      <div
        className="pointer-events-none absolute top-0 left-0 -z-10 h-px w-px overflow-hidden opacity-0"
        aria-hidden="true"
      >
        <label>
          Website
          <input
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            defaultValue=""
          />
        </label>
      </div>
      <label className="mt-4 block">
        <span className="text-xs font-medium text-zinc-500">Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          className="mt-1 h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
        />
      </label>
      {state.error ? (
        <p role="alert" className="mt-3 text-sm leading-6 text-red-700">
          {state.error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-zinc-900 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}
