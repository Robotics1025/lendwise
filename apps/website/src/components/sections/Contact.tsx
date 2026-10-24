import { LEGAL } from "@/content/legal";

import { Icon, type IconName } from "../Icon";
import { SectionHeading, reveal } from "./SectionHeading";

export function Contact() {
  const cards: { id: string; icon: IconName; title: string; text: string; value: string; extra?: string }[] = [
    { id: "contact-email", icon: "mail", title: "Email", text: "Reach our support team", value: LEGAL.email },
    { id: "contact-phone", icon: "phone", title: "Phone", text: "Talk to our team", value: LEGAL.phone, extra: `WhatsApp ${LEGAL.whatsapp}` },
    { id: "contact-office", icon: "map-pin", title: "Office", text: "Visit us in person", value: LEGAL.address },
  ];
  return (
    <section id="contact" aria-labelledby="contact-title" className="section">
      <div className="container-site">
        <SectionHeading id="contact-title" title="Have Questions? Contact Us" sub="Our team is here to help you understand any part of a loan before you decide." />
        <ul className="grid gap-4 md:grid-cols-3">
          {cards.map((card, i) => (
            <li key={card.id} data-testid={card.id} {...reveal(i)} className="card-site flex items-start gap-4 p-6">
              <span className="icon-tile">
                <Icon name={card.icon} />
              </span>
              <div>
                <h3 className="text-lg font-bold">{card.title}</h3>
                <p className="text-sm text-text-muted">{card.text}</p>
                <p className="mt-2 font-semibold">{card.value}</p>
                {card.extra ? <p className="text-sm text-text-muted">{card.extra}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
