"use client";

import { useSelectedLayoutSegment } from "next/navigation";

import { DashHeader } from "./DashHeader";

/**
 * Chooses the portal frame for the current page. The full Apply page (/apply opened directly) gets
 * the landing page's header and no sidebar; every other page, including the dashboard behind the
 * Apply overlay, keeps the dark sidebar and top bar. While the overlay is open the selected segment
 * is still the page underneath, so the frame does not change behind it.
 */
export function PortalChrome({
  rail,
  top,
  tabs,
  landingTop,
  footer,
  name,
  firstName,
  children,
}: {
  rail: React.ReactNode;
  top: React.ReactNode;
  tabs: React.ReactNode;
  landingTop: React.ReactNode;
  footer: React.ReactNode;
  /** Shown in the desktop header's profile menu. */
  name: string;
  firstName: string;
  children: React.ReactNode;
}) {
  const segment = useSelectedLayoutSegment();
  if (segment === "apply") {
    return (
      <div className="min-h-dvh bg-surface-raised">
        {landingTop}
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 outline-none sm:px-6 lg:px-8">
          {children}
        </main>
        <div className="mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 lg:px-8">{footer}</div>
      </div>
    );
  }
  // Figma "Lend System overview" frame: navy sidebar around a rounded content panel. On desktop only
  // the panel scrolls, so the frame stays put. Phones keep the compact top bar and bottom tabs.
  return (
    <div className="dash flex min-h-dvh bg-[var(--d-frame)] lg:h-dvh lg:overflow-hidden lg:p-[12px] lg:pl-0">
      {rail}
      <div className="flex min-w-0 flex-1 flex-col">
        {top}
        <div
          data-portal-scroll
          className="flex flex-1 flex-col bg-[var(--d-panel)] lg:overflow-y-auto lg:rounded-tl-[48px] lg:rounded-tr-[20px] lg:rounded-br-[20px] lg:rounded-bl-[48px]"
        >
          <div className="sticky top-0 z-20 hidden bg-[var(--d-panel)] lg:block">
            <DashHeader
              name={name}
              greeting={
                segment === null ? (
                  <h1 className="text-[22px] font-bold text-[var(--d-heading)]">
                    {firstName ? `Welcome back, ${firstName}` : "Welcome back"} <span aria-hidden="true">👋</span>
                  </h1>
                ) : null
              }
            />
          </div>
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-6 outline-none sm:px-6 lg:px-[22px] lg:pb-10 lg:pt-2">
            {children}
          </main>
          <div className="mx-auto w-full max-w-[1280px] px-4 pb-28 sm:px-6 lg:px-[22px] lg:pb-8">{footer}</div>
        </div>
      </div>
      {tabs}
    </div>
  );
}
