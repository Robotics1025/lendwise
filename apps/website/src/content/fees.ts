/**
 * Every fee and charge (UMRA GL 12(4); research §4 item 5). Product fees come from the published
 * product; the rest are policy values that need owner/counsel approval, shown as "[TBC]" until then
 * (the placeholder guard blocks production builds while they remain).
 */
export const POLICY_CHARGES: { name: string; amount: string; when: string }[] = [
  {
    name: "Early repayment",
    amount: "[TBC]",
    when: "Repaying part or all of your loan before it is due. Early repayment is your legal right.",
  },
  {
    name: "Late payment",
    amount: "[TBC]",
    when: "Only if a payment is late. Simple interest only, never compounded, and capped as UMRA rules require.",
  },
  {
    name: "Mobile money charges",
    amount: "Set by your network",
    when: "MTN or Airtel may charge their usual fee when you send a repayment. We don't add to it.",
  },
];

export const NEVER_CHARGE = [
  "Interest on interest (compound interest)",
  "Anything for checking your loan cost",
  "Any fee that is not in this table",
];
