import type { PublishedProduct } from "@lendwise/api-types";

import { BRAND } from "@/content/brand";
import { productCopy } from "@/lib/product-copy";

import { Icon, type IconName } from "../Icon";
import { SectionHeading, reveal } from "./SectionHeading";

export function WhyChoose({ product }: { product: PublishedProduct }) {
  const copy = productCopy(product);
  const features: { icon: IconName; title: string; text: string }[] = [
    { icon: "smartphone", title: "Quick Application", text: "Apply from your phone with your NIN and mobile money number. No paperwork to carry." },
    { icon: "clock", title: "Fast Decisions", text: "Follow your application in your dashboard and get a clear answer, with the reasons." },
    { icon: "calendar-check", title: "Flexible Repayment", text: `Choose ${copy.terms} and repay by mobile money, with a receipt every time.` },
    { icon: "shield-check", title: "Secure & Reliable", text: "Licensed by UMRA. Your data is encrypted in transit, and we never ask for your PIN." },
  ];
  return (
    <section id="about" aria-labelledby="why-title" className="section">
      <div className="container-site">
        <SectionHeading
          id="why-title"
          title={`Why Choose ${BRAND.name}?`}
          sub="A simple, secure way to borrow, with the full cost in front of you from the start."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f, i) => (
            <li key={f.title} {...reveal(i)} className="card-site p-6">
              <span className="icon-tile">
                <Icon name={f.icon} />
              </span>
              <h3 className="mt-5 text-lg font-bold">{f.title}</h3>
              <p className="mt-2 text-text-muted">{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
