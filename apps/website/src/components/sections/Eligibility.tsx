import { Icon, type IconName } from "../Icon";
import { SectionHeading, reveal } from "./SectionHeading";

const TILES: { icon: IconName; title: string; text: string }[] = [
  { icon: "calendar-check", title: "18 or over", text: "You must be an adult to borrow." },
  { icon: "id-card", title: "A National ID (NIN)", text: "We use it to confirm who you are." },
  { icon: "smartphone", title: "Mobile money in your name", text: "An MTN MoMo or Airtel Money line registered to you." },
  { icon: "banknote", title: "A regular income", text: "Salary, business, farming or casual work all count." },
];

export function Eligibility() {
  return (
    <section id="eligibility" aria-labelledby="eligibility-title" className="section">
      <div className="container-site">
        <SectionHeading
          id="eligibility-title"
          title="Who can apply"
          sub="Check these before you apply. Every loan is subject to an assessment of your ability to repay."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TILES.map((tile, i) => (
            <li key={tile.title} {...reveal(i)} className="flex items-start gap-4 rounded-[14px] border border-[var(--site-line)] bg-surface p-5">
              <span className="icon-tile size-11">
                <Icon name={tile.icon} size={22} />
              </span>
              <div>
                <h3 className="font-bold">{tile.title}</h3>
                <p className="mt-1 text-sm text-text-muted">{tile.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
