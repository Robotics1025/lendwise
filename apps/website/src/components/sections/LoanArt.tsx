import type { IconName } from "../Icon";
import { Icon } from "../Icon";

/**
 * Animated illustration for a loan card: the loan's icon on a floating tile over a soft blob, with
 * drifting coins, a money chip and twinkling sparkles. Pure CSS motion (no GIF): sharp, a few hundred
 * bytes, follows the theme, and stops when the visitor asks for reduced motion.
 */
export function LoanArt({ icon, label }: { icon: IconName; label: string }) {
  return (
    <div aria-hidden="true" className="loan-art">
      <span className="loan-art-blob" />
      <span className="loan-art-ring" />
      <span className="loan-art-tile anim-float">
        <Icon name={icon} size={72} />
      </span>
      <span className="loan-art-chip anim-float-slow">{label}</span>
      <span className="loan-art-coin loan-art-coin-a anim-float-slow" />
      <span className="loan-art-coin loan-art-coin-b anim-float" />
      <span className="loan-art-spark loan-art-spark-a anim-twinkle" />
      <span className="loan-art-spark loan-art-spark-b anim-twinkle" />
      <span className="loan-art-spark loan-art-spark-c anim-twinkle" />
    </div>
  );
}
