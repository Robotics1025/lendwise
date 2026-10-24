import { LEGAL } from "@/content/legal";

import { Icon } from "../Icon";

export function Complaints() {
  return (
    <section id="complaints" aria-labelledby="complaints-title" data-reveal="" style={{ "--reveal-i": 2 } as React.CSSProperties} className="card-site flex flex-col p-6 sm:p-7">
      <span className="icon-tile">
        <Icon name="message-circle" />
      </span>
      <h2 id="complaints-title" className="mt-5 text-2xl font-bold">
        Complaints
      </h2>
      <ol className="mt-4 flex list-decimal flex-col gap-3 pl-5 text-text-muted marker:font-semibold marker:text-text">
        <li>
          Contact us by phone <span className="font-semibold text-text">{LEGAL.phone}</span>, WhatsApp, email{" "}
          <span className="font-semibold text-text">{LEGAL.email}</span> or at our office.
        </li>
        <li>We aim to resolve every complaint within 30 days and tell you the outcome in writing.</li>
        <li>
          Not satisfied? Escalate to the Uganda Microfinance Regulatory Authority (UMRA). UMRA contact details:{" "}
          <span className="font-semibold text-text">[TBC]</span>.
        </li>
      </ol>
    </section>
  );
}
