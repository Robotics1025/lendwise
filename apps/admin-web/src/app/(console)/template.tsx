/**
 * A template (unlike a layout) mounts afresh on every navigation, so each page plays the
 * `page-enter` fade-up. Pure CSS: it runs before hydration too, and the reduced-motion rule in
 * globals.css switches it off.
 */
export default function ConsoleTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
