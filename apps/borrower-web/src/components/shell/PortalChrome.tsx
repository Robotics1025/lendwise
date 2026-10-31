"use client";

import { useSelectedLayoutSegment } from "next/navigation";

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
  children,
}: {
  rail: React.ReactNode;
  top: React.ReactNode;
  tabs: React.ReactNode;
  landingTop: React.ReactNode;
  footer: React.ReactNode;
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
  // Mailtrap-style frame: dark rail and top bar around a rounded content panel. On desktop only the
  // panel scrolls, so the frame stays put.
  return (
    <div className="flex min-h-dvh bg-frame lg:h-dvh lg:overflow-hidden">
      {rail}
      <div className="flex min-w-0 flex-1 flex-col">
        {top}
        <div data-portal-scroll className="flex flex-1 flex-col bg-surface-raised lg:overflow-y-auto lg:rounded-tl-3xl">
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 outline-none sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
            {children}
          </main>
          <div className="mx-auto w-full max-w-6xl px-4 pb-28 sm:px-6 lg:px-8 lg:pb-8">{footer}</div>
        </div>
      </div>
      {tabs}
    </div>
  );
}
