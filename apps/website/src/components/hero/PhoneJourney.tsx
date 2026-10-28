import { formatUGX } from "@lendwise/ui";

import { BRAND } from "@/content/brand";
import { JOURNEY } from "@/content/journey";
import { formatTerm } from "@/lib/format";

import { Icon } from "../Icon";
import { JourneyPlayer } from "./JourneyPlayer";
import "./phone-journey.css";

/**
 * Four-frame phone illustration of the real journey: amount entry → total shown → money sent
 * SMS → repayment receipt. Pure CSS keyframes (12 s loop); static frame 2 under reduced motion.
 */
export function PhoneJourney() {
  const amount = formatUGX(JOURNEY.amount);
  return (
    <JourneyPlayer label="Illustration: enter an amount, see the total you repay, receive the money on mobile money, then get a receipt for each payment.">
      <div className="pj-phone">
        <div className="pj-notch" />
        <div className="pj-screen">
          <div className="pj-frame">
            <p className="pj-kicker">Check your cost</p>
            <p className="pj-label">Amount</p>
            <p className="pj-field money">
              {amount}
              <span className="pj-caret" />
            </p>
            <p className="pj-label">Months</p>
            <div className="pj-chips">
              <span>3</span>
              <span className="pj-chip-on">{JOURNEY.term}</span>
              <span>9</span>
              <span>12</span>
            </div>
            <span className="pj-button">See my cost</span>
          </div>

          <div className="pj-frame">
            <p className="pj-kicker">Total you repay</p>
            <p className="pj-total money">{formatUGX(JOURNEY.totalRepayable)}</p>
            <dl className="pj-rows">
              <div>
                <dt>You receive</dt>
                <dd className="money">{amount}</dd>
              </div>
              <div>
                <dt>Interest</dt>
                <dd className="money">{formatUGX(JOURNEY.totalInterest)}</dd>
              </div>
              <div>
                <dt>Fees</dt>
                <dd className="money">UGX 0</dd>
              </div>
              <div>
                <dt>Term</dt>
                <dd className="money">{formatTerm(JOURNEY.term, JOURNEY.termUnit)}</dd>
              </div>
            </dl>
          </div>

          <div className="pj-frame pj-sms">
            <p className="pj-kicker">Messages</p>
            <div className="pj-bubble">
              <p className="pj-bubble-from">{BRAND.name}</p>
              <p>
                {amount} sent to MTN {JOURNEY.phoneHint}…
              </p>
            </div>
            <p className="pj-time">Just now</p>
          </div>

          <div className="pj-frame pj-receipt">
            <span className="pj-tick">
              <Icon name="check" size={26} />
            </span>
            <p className="pj-receipt-title">Payment received. Thank you.</p>
            <p className="pj-receipt-sub">A receipt is sent for every payment.</p>
          </div>
        </div>
        <div className="pj-dots">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </JourneyPlayer>
  );
}
