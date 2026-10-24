import type { PublishedProduct } from "@zenka/api-types";

import type { ServerQuote } from "@/lib/quotes";

import { Calculator } from "./Calculator";

export function CalculatorSection({ product, serverQuote }: { product: PublishedProduct; serverQuote: ServerQuote }) {
  return (
    <section id="calculator" aria-labelledby="calculator-title" className="section calc-section">
      <div className="container-site">
        <h2 id="calculator-title" className="section-title">
          See exactly what you&apos;ll repay
        </h2>
        <p className="section-sub">
          Move the slider or type an amount, then pick your months. You see the total, every fee and every payment
          before you share any personal details.
        </p>
        <div className="mt-10">
          <Calculator
            product={product}
            initialQuote={serverQuote.quote}
            initialAmount={serverQuote.amount}
            initialMonths={serverQuote.months}
            initialAmountText={serverQuote.amountText}
            initialError={serverQuote.error}
            notice={serverQuote.notice}
          />
        </div>
      </div>
    </section>
  );
}
