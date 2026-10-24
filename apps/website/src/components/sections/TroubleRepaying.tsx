import { LEGAL } from "@/content/legal";

import { Icon } from "../Icon";

export function TroubleRepaying() {
  return (
    <section id="trouble-repaying" aria-labelledby="trouble-title" data-reveal="" style={{ "--reveal-i": 1 } as React.CSSProperties} className="card-site flex flex-col p-6 sm:p-7">
      <span className="icon-tile">
        <Icon name="life-buoy" />
      </span>
      <h2 id="trouble-title" className="mt-5 text-2xl font-bold">
        If you have trouble repaying
      </h2>
      <ul className="mt-4 flex flex-col gap-3 text-text-muted">
        <li>
          Tell us early: call <span className="font-semibold text-text">{LEGAL.phone}</span> or WhatsApp{" "}
          <span className="font-semibold text-text">{LEGAL.whatsapp}</span>. We explain your options in writing.
        </li>
        <li>Late charges are simple interest only, never compounded, and capped. See the fees table.</li>
        <li>We never shame you, and we never contact your family or friends.</li>
        <li>You can repay early at any time to reduce what you owe.</li>
      </ul>
    </section>
  );
}
