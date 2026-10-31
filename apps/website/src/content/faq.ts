import { BRAND } from "./brand";
import { LEGAL } from "./legal";

/** FAQ grouped by topic (research §4 item 12). Answers stay factual; policy values are [TBC]. */
export const FAQ: { topic: string; items: { q: string; a: string }[] }[] = [
  {
    topic: "Cost and fees",
    items: [
      {
        q: "How much will my loan cost?",
        a: "The full cost, every fee and every payment are shown in your quote before you apply, and again in the offer before you accept. Nothing is charged that is not in that offer.",
      },
      {
        q: "Are there any fees?",
        a: "Every fee and charge is shown in shillings in your quote before you apply and in the offer before you accept. If a fee isn't listed there, we don't charge it.",
      },
    ],
  },
  {
    topic: "Applying",
    items: [
      {
        q: "Who can apply?",
        a: "You need to be 18 or over, have a Ugandan National ID (NIN), a mobile money line registered in your name and a regular income.",
      },
      {
        q: "Does checking my cost affect my credit record?",
        a: "No. Checking your cost needs no personal details at all. Your credit reference is only checked if you choose to apply.",
      },
      {
        q: "Does applying mean I will get a loan?",
        a: "No. Every application is assessed on your ability to repay. If we can offer you a loan, you see the full Key Facts and decide whether to accept.",
      },
    ],
  },
  {
    topic: "Mobile money",
    items: [
      {
        q: "How do I receive the money?",
        a: "If you accept an offer, the money is sent to your MTN MoMo or Airtel Money line. You get an SMS when it is sent.",
      },
      {
        q: "How do I repay?",
        a: "By mobile money. You get a receipt for every payment, and your dashboard shows what you have paid and what is left.",
      },
    ],
  },
  {
    topic: "Repaying early or late",
    items: [
      {
        q: "Can I repay early?",
        a: `Yes, repaying early is your right. Any charge for it is shown in your offer before you accept (currently ${"[TBC]"}).`,
      },
      {
        q: "What happens if I pay late?",
        a: "Talk to us as early as you can. Late charges are simple interest only, never compounded, and capped. We never shame you or contact your family or friends.",
      },
    ],
  },
  {
    topic: "Data and complaints",
    items: [
      {
        q: "What do you do with my data?",
        a: `We use what you tell us to assess and manage your loan, and share it only with the credit reference bureau and your mobile network as the law requires. ${BRAND.name} is registered with the Personal Data Protection Office, registration no. ${LEGAL.pdpoRegistration}.`,
      },
      {
        q: "How do I complain?",
        a: "Contact us by phone, WhatsApp, email or at our office. We aim to resolve every complaint within 30 days, and you can escalate to UMRA if you are not satisfied.",
      },
    ],
  },
];
