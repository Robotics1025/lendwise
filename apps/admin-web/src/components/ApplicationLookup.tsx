"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

export function ApplicationLookup() {
  const router = useRouter();
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = id.trim();
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(trimmed)) {
      setError("Enter a valid application id (letters, digits, - and _).");
      return;
    }
    router.push(`/applications/${encodeURIComponent(trimmed)}`);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
      <div className="flex-1">
        <label htmlFor={inputId} className="block font-medium">Application id</label>
        <input
          id={inputId}
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setError(null);
          }}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-1 w-full rounded-md border border-slate-400 bg-white p-2 font-mono text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
        />
        {error && <p id={errorId} role="alert" className="mt-1 text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}
      </div>
      <button type="submit" className="btn btn-primary">Open application</button>
    </form>
  );
}
