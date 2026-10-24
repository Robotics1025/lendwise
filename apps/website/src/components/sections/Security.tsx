import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

import { Icon } from "../Icon";

export function Security() {
  return (
    <section id="security" aria-labelledby="security-title" data-reveal="" className="card-site flex flex-col p-6 sm:p-7">
      <span className="icon-tile">
        <Icon name="lock" />
      </span>
      <h2 id="security-title" className="mt-5 text-2xl font-bold">
        Staying safe
      </h2>
      <ul className="mt-4 flex flex-col gap-3 text-text-muted">
        <li>Our website and app only talk to our systems over an encrypted connection (HTTPS).</li>
        <li>We will never ask for your Mobile Money PIN or a password by phone, SMS or WhatsApp.</li>
        <li>We never ask you to send money to get a loan.</li>
        <li>
          Not sure a call is from {BRAND.name}? Hang up and call us on <span className="font-semibold text-text">{LEGAL.phone}</span>.
        </li>
      </ul>
    </section>
  );
}
