/*
 * Send button with a paper plane that lifts on hover and flies off while sending. The idea is
 * adapted from the animated "Send" buttons on Uiverse.io (https://uiverse.io, MIT licence),
 * rebuilt here with the console's Tailwind tokens; the `lw-fly` keyframes live in globals.css.
 */
import { Icon } from "../Icon";

export function SendButton({ busy, disabled }: { busy: boolean; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      className="group relative inline-flex min-h-11 items-center gap-2 overflow-hidden rounded-full bg-brand-mint py-2 pl-4 pr-5 font-semibold text-brand-navy shadow-[var(--glow-mint)] transition-[background-color,transform] duration-200 hover:bg-brand-mint-hover active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none"
    >
      <span
        aria-hidden="true"
        className={`inline-flex transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:rotate-12 ${
          busy ? "motion-safe:animate-[lw-fly_0.9s_ease-in-out_infinite]" : ""
        }`}
      >
        <Icon name="send" size={18} />
      </span>
      <span>{busy ? "Sending…" : "Send"}</span>
    </button>
  );
}
