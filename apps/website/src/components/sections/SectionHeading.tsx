export function SectionHeading({ id, title, sub }: { id: string; title: string; sub?: string }) {
  return (
    <div className="mb-10 sm:mb-12">
      <h2 id={id} className="section-title">
        {title}
      </h2>
      {sub ? <p className="section-sub">{sub}</p> : null}
    </div>
  );
}

/** Stagger index for RevealOnScroll (40 ms steps). */
export function reveal(i: number) {
  return { "data-reveal": "", style: { "--reveal-i": i } as React.CSSProperties };
}
