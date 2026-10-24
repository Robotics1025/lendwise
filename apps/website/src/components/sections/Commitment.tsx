import { Icon, type IconName } from "../Icon";

const RINGS: { icon: IconName; label: string }[] = [
  { icon: "eye", label: "Clarity" },
  { icon: "headset", label: "Support" },
  { icon: "shield-check", label: "Security" },
];

export function Commitment() {
  return (
    <section aria-labelledby="commitment-title" className="pb-16 sm:pb-20">
      <div className="container-site">
        <div data-reveal="" className="commitment on-dark grid items-center gap-10 rounded-[24px] p-8 text-white sm:p-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h2 id="commitment-title" className="text-[1.75rem] leading-tight font-bold text-brand-mint sm:text-4xl">
              Our Commitment
            </h2>
            <p className="mt-4 max-w-lg text-lg text-text-on-dark-muted">
              Clear figures before you decide, respectful communication while you repay, and care with your money and
              your data throughout.
            </p>
          </div>
          <ul className="flex flex-wrap justify-start gap-6 sm:gap-10 lg:justify-end">
            {RINGS.map((ring) => (
              <li key={ring.label} data-testid="commitment-ring" className="flex flex-col items-center gap-3">
                <span className="ring-icon">
                  <Icon name={ring.icon} size={30} />
                </span>
                <span className="font-semibold">{ring.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
