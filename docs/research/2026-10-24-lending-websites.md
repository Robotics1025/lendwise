# Lending website UX research for Zenka (Uganda, UGX, mobile money)

Date: 2026-10-24
Status: research input, not legal advice. Everything in the Uganda compliance section needs confirmation by Ugandan counsel and UMRA before launch.

## 0. Method and coverage

- Pages were fetched on 2026-10-24 with a text fetcher. For pages that fetched, raw HTML was also pulled with `curl` to check fonts, colours, script counts and viewport tags.
- **Blocked pages:**
  - SoFi (`sofi.com`) and Upstart (`upstart.com`) returned HTTP 403 or a bot challenge.
  - The Wayback Machine was not reachable from this environment.
  - The `agent-browser` CLI is not installed here, so no screenshots were taken.
  - For SoFi and Upstart, the details below come from search-engine extracts of their own pages and from third-party reviews. Each claim names its source.
- **Lenders that changed or closed:**
  - LightStream (Truist) has stopped taking applications. Its homepage now reads "We are no longer accepting applications" (https://www.lightstream.com/). Truist agreed on 14 Oct 2026 to sell substantially all LightStream assets to Carlyle (https://last10k.com/sec-filings/tfc/0000092230-26-000108.htm, https://capwolf.com/lightstream-stops-new-loans-6-strong-alternatives-to-consider/).
  - Marcus by Goldman Sachs "ended its online lending program in 2023" (https://www.finder.com/personal-loans/marcus-by-goldman-sachs-personal-loans).
  - LendingClub's personal-loan URL now 301-redirects to "Happen Bank" (https://www.lendingclub.com/personal-loan → https://www.happen.com/personal-loan?b=lc).
  - Kabbage's platform was bought by American Express in 2020. The legacy loan book became KServicing, which filed for Chapter 11 in 2022 (https://en.wikipedia.org/wiki/Kabbage).
  - Fundbox's homepage now targets embedded-finance platform partners rather than SMB borrowers (https://fundbox.com/).
- Visual and motion observations are limited to what HTML and CSS reveal. No live rendering was recorded.

---

## 1. Lender-by-lender findings

### 1.1 Prosper (personal loans), https://www.prosper.com/personal-loans
- **Hero:**
  - Headline: "Get your offer in minutes."
  - Inline amount field with validation text: "Amount must be between $2k-50k."
  - Primary CTA: **"Check your rate"**. Secondary link: "I have an offer code."
  - Source: https://www.prosper.com/personal-loans
- **Soft-pull copy:** "Checking your rate won't affect your credit score", repeated next to each CTA (same source).
- **APR disclosure:**
  - Footnote 3 gives 8.99%–35.99% APR, 2–6 year terms and a 1%–9.99% origination fee.
  - The page also states the *average* APR actually funded (24.19% for 3-year loans, Q1 2026). That is a useful honesty pattern.
- **Representative example (footnote):**
  - $10,000, 3 years, 17.29% interest rate, 8.99% origination fee, giving 24.19% APR.
  - The borrower *receives $9,101.00* and makes "36 scheduled monthly payments of $357.97."
  - This shows net disbursed versus borrowed, which is the key fee-transparency move.
- **Calculators:**
  - A debt-consolidation savings illustration labelled "For illustrative purposes only."
  - A payment grid at a fixed 10% APR for each amount and term (e.g. $2,000 over 2 years is $92.29 per month).
- **FAQ:** lists the "4 types of fees" (origination, check payment, late, insufficient funds).
- **Trust signals:**
  - Verifiable: BBB Accredited, NMLS Consumer Access link, lender of record named (WebBank), Equal Housing Lender.
  - Marketing or vanity: Trustpilot 4.6, "$31B+ funded", "1.6M+ customers", press-logo wall, Money.com award, Norton badge, "256-bit encryption."
- **How it works:** 3 steps: get your rate, choose your monthly payment, get funds "as soon as 1 business day" (with a footnote).
- **Inconsistency found:** the FAQ says a score under 600 may not qualify, and elsewhere says 640 or higher is required. This is a content-governance failure to avoid.
- **Footer:** "not guaranteed" eligibility, USA PATRIOT Act ID notice, Licensing & Disclosures link, NMLS link, address.

### 1.2 LendingClub, now Happen Bank, https://www.happen.com/personal-loan?b=lc
- **Hero:**
  - Headline: "Get a personal loan with a competitive, fixed rate."
  - Subhead: "Once approved for funding, we'll send your money in as little as 24 hours" (with a footnote).
  - CTA: **"Check Your Rate"**. Secondary: "Respond to Mail Offer."
- **Soft-pull copy:**
  - Hero: "Checking your rate won't impact your credit score."
  - Footnote: it "generates a soft inquiry."
  - FAQ: a hard inquiry happens only if a loan is issued.
- **APR disclosure:**
  - 5.96%–35.99% APR and a 0%–8% origination fee, "valid as of July 06, 2026". Dating the rates is a good pattern.
  - Representative example: $15,262 over 36 months at 13.99% with a 6% fee ($916), giving 18.40% APR. The borrower "will receive $14,346" and makes 36 payments of $522.
- **Proof claims:**
  - "76% of offers generated in under a minute (April–June 2026)." This is a metric with a stated period and denominator.
- **Trust signals:**
  - Verifiable: Member FDIC, NMLS ID 167439, Equal Housing Lender.
  - Vanity: "5 million members", app-store rating, a named testimonial, and an unexplained "$100B" badge (an anti-pattern: an unlabeled number).
- **Calculator:** none.
- **Footer:** "Credit eligibility is not guaranteed", "subject to credit approval."

### 1.3 Best Egg, https://www.bestegg.com/personal-loans/
- **Hero:**
  - Headline: "Personal loans to help you move forward."
  - CTA: **"View offers"** (header CTA: "Get started"). The form asks for email plus an optional offer code.
- **Soft-pull copy:**
  - "Checking your rate won't impact your credit score", repeated in the hero, the calculator and the FAQ.
  - The FAQ warns that accepting creates "a hard inquiry … that could impact your credit score."
- **Calculator (best example found):**
  - Inputs: an amount slider ($2,000–$50,000), a 36- or 60-month term, and a self-reported credit band (Poor ≤559 … Excellent 810–850).
  - Output: "Estimated Monthly Payment\*".
  - Fee disclosed *inside the calculator*: "origination fee of up to 9.99% … deducted from your loan proceeds."
- **APR disclosure:**
  - 6.99%–35.99%, shown in the calculator, the FAQ and the footer.
  - Two representative examples in the footer.
  - State-specific minimums and states where loans are unavailable are listed.
- **Trust signals:**
  - Verifiable: BBB A+, lender banks named (Cross River Bank and Column N.A., Member FDIC).
  - Vanity or social: Trustpilot "9,000+ reviews", testimonials.
- **Funding-speed honesty:** "About half of our customers get their money the next day." This is a hedged, proportion-based claim rather than "instant money."
- **Visual (from HTML):**
  - Fonts: Gordita, plus Rza for display.
  - Palette: navy (#092951, #011835), warm yellow (#FFDC82), coral (#FF5649), cream (#FAF7F0).
  - 61 `<script>` tags in the HTML (heavy).
  - Viewport allows zoom up to 2x.

### 1.4 Avant, https://www.avant.com/personal-loans
- **Hero:**
  - Headline in all caps: "PURSUE YOUR GOALS WITH A PERSONAL LOAN."
  - CTAs: **"CHECK YOUR LOAN OPTIONS"** and "SEE IF YOU QUALIFY."
  - Soft-pull line: "CHECKING YOUR LOAN OPTIONS DOES NOT IMPACT YOUR CREDIT SCORE."
- **Terms strip:** three stat tiles for amount ($2,000–$35,000), APR (9.95%–35.99%) and term (24–60 months), each with an asterisk to a footnote.
- **Fees:**
  - "Administration fee up to 9.99%", deducted from proceeds.
  - The footnote explains that the fee forms part of principal and accrues interest.
  - Representative example: a $5,700 loan, amount financed $5,130.57, 29.95% APR, $217.66 per month.
- **Rate selector:** a state dropdown, "Rates and terms for the state of …", instead of a calculator.
- **Trust signals:**
  - "Avant branded credit products are issued by WebBank."
  - NMLS numbers and state licence numbers (e.g. CT Small Loan Company Licence #SLC-1246731).
  - A New Mexico complaint phone number in the footer.
  - "THIS IS A LOAN SOLICITATION ONLY. AVANT, LLC IS NOT THE LENDER."
- **How it works:** Apply online, Get a fast decision, Receive your funds, with a cut-off footnote ("approved by 4:30pm CT").
- **Visual:** Cera Pro font family, blue #0d5bff on dark #2a2a3f. All-caps headings hurt readability for long strings.

### 1.5 SoFi (blocked; sources are search extracts and reviews)
- **Soft-pull copy:** checking your rate doesn't affect your credit score. A full (hard) credit report is requested only "if you choose a product and continue your application" (search extract of https://www.sofi.com/landing/offer-landing/prequalified-personal-loan).
- **APR disclosure:**
  - Ranges are shown "with AutoPay" and member discounts (6.99%–35.49% APR), and are dated: "current as of 12/25/25 and are subject to change without notice" (same source; https://www.sofi.com/personal-loans-referral-program/).
  - The AutoPay discount is 0.25%. AutoPay is "not required to receive a loan," and the discount is lost in months without automatic payment (https://www.moneycrashers.com/sofi-personal-loan-review/).
- **Lesson:** advertising the *discounted* floor rate is common but borderline. If Zenka uses discounts, show the undiscounted range alongside.

### 1.6 Upstart (blocked; sources are search extracts)
- **Soft-pull copy:** "checking your rate on Upstart will not affect your credit score." The page adds that accepting triggers a hard inquiry (search extract of https://upstart.com/).
- **APR disclosure:**
  - Fixed APR 6.3%–35.99%, dated June 2026, with "lowest rates only available to the most qualified applicants."
  - Representative example: $10,000 over 60 months at 19.08% with an 8.15% origination fee ($815), giving 23.37% APR. The borrower receives $9,185 and pays 60 × $261 (search extract; https://wallethub.com/profile/upstart-13950649i).
- **Positioning:** a homepage hero with the alt text "A man checking his rate for an Upstart powered personal loan." Upstart also serves bank partners on white-label subdomains (https://nwcu.upstart.com).

### 1.7 LightStream (closed to new applications)
- The current page shows only a closure notice, service hours, a PO box, "Lending services provided by Truist Bank", a Norton badge and a "You are leaving LightStream.com" third-party link interstitial (https://www.lightstream.com/).
- **Historic positioning, per a review:**
  - "No origination fee, no late fee, no prepayment penalty."
  - A Rate Beat program that "could beat a qualifying competitor's unsecured loan rate by 0.10 percentage points."
  - An AutoPay discount of 0.50 points.
  - "No soft-pull prequalification, so checking your rate triggers a hard credit inquiry."
  - Source: https://www.bills.com/reviews/loans/truist-personal-loan-review
- **Lesson:** if you *do* hard-pull, say so before the user starts.

### 1.8 Marcus by Goldman Sachs (retired 2023)
- Marcus "did not charge origination fees, prepayment penalties or late fees."
- After 12 consecutive on-time payments, a borrower could defer one payment with interest waived.
- Rates were 6.99%–24.99% APR.
- Source: https://www.finder.com/personal-loans/marcus-by-goldman-sachs-personal-loans
- **Lesson:** "No fees" was the entire brand. It is only credible if literally true across the fee schedule.

### 1.9 OnDeck (SMB), https://www.ondeck.com/
- **Hero:**
  - Headline: "Business funding up to $400K — built for simplicity."
  - Subhead: "Apply in minutes. Get funds as soon as 24 hours later.†"
  - CTAs: **"Apply Now"** and "See My Options."
  - Soft-pull copy: "No cost. No impact to your credit." and "Check your eligibility without affecting your credit score."
- **Eligibility shown up front as four tiles:**
  - 1 year in business
  - business checking account
  - $100K annual revenue
  - 625 FICO
- **Rates:** the page states *average* APRs: "53.2% APR" for term loans and "59.8% APR" for lines of credit. That is unusually candid, and good.
- **Trust signals:**
  - Verifiable: BBB A+, lender named (OnDeck entity or Celtic Bank).
  - Vanity: "185K+ businesses funded since 2006", "$25 Billion+ delivered", press logos.
- **How it works:** Complete the application, Get a decision (with a loan advisor), Receive your funds.

### 1.10 Bluevine (SMB line of credit), https://www.bluevine.com/line-of-credit
- **Hero:**
  - Headline: "Grow with a business line of credit."
  - Subhead: "Get up to $250,000 …"
  - CTA: **"Start application."**
  - "Apply with no impact to your credit score." Footnote: accepting an offer may cause a hard inquiry.
- **Rates:** "rates as low as 7.8% for top qualifying customers" plus a footnote: "Additional fees apply." A floor-rate headline with fees deferred to a footnote is a pattern to avoid.
- **Eligibility list:** $10k monthly revenue, 625+ FICO, 12+ months in business, ineligible states, required documents.
- **How it works:** 4 steps, and the fourth is "Make automatic repayments." Showing the repayment step is good practice.
- **FAQ:** the richest SMB FAQ found, covering product definition, eligibility, documents, credit impact, timing, repayment and credit-line increases.

### 1.11 Fundbox and Kabbage
- **Fundbox:**
  - Now platform/B2B. Hero: "The capital layer behind the small business economy."
  - CTAs: "Launch with Fundbox" and "Apply now."
  - Verifiable footer: "originated by First Electronic Bank or Lead Bank" and "California Financing Law license 60DBO-48774."
  - Source: https://fundbox.com/
- **Kabbage:** absorbed into American Express business products (https://en.wikipedia.org/wiki/Kabbage). No standalone marketing site to study.

### 1.12 Cross-lender patterns (summary table)

| Pattern | Seen at | Note |
|---|---|---|
| CTA "Check your rate" | Prosper, Happen/LendingClub, Upstart, SoFi | The de facto standard. Lower commitment than "Apply." |
| CTA "View offers" / "See if you qualify" / "Check your loan options" | Best Egg, Avant | Same intent, softer wording |
| CTA "Apply now" / "Start application" | OnDeck, Bluevine | SMB sites are more direct |
| Soft-pull line next to every CTA | All the US personal lenders above | Always paired with "hard inquiry if you accept" in an FAQ or footnote |
| APR range plus a representative example in footnotes | Prosper, Happen, Best Egg, Avant, Upstart | Examples state **amount received after fees** and **payment × count** |
| Rates dated ("as of …") | Happen, SoFi, Upstart | Good practice |
| Average actual APR disclosed | Prosper, OnDeck | Rare. The most honest single number. |
| Fee shown inside the calculator | Best Egg | Rare and very good |
| Lender of record and licence IDs | All (WebBank, Cross River, Celtic, Happen NMLS, Avant state licences) | Verifiable trust |
| BBB, Trustpilot, press logos, "$XB funded", "X million customers" | Most | Vanity or semi-verifiable |
| 3-step "How it works" | Prosper, Happen, Best Egg, Avant, OnDeck | Bluevine adds a 4th repayment step |
| Eligibility tiles before applying | OnDeck, Bluevine | Reduces wasted applications |

---

## 2. Research on UX, trust and forms

- **NN/g trust factors:** "design quality, up-front disclosure, comprehensive and current content, and connection to the rest of the web." Fees should be visible before users are asked for details. If users cannot see how a site makes money, "their trust in the site will be lowered" (https://www.nngroup.com/articles/trustworthy-design/, https://www.nngroup.com/articles/communicating-trustworthiness/).
- **NN/g Hierarchy of Trust:** sites must earn trust before asking for sensitive financial data. Do not demand personal details before showing value (https://www.nngroup.com/articles/commitment-levels/). For Zenka, the calculator and sample cost come *before* any phone number or NIN field.
- **Baymard, inline validation:**
  - 31% of sites have no inline validation.
  - Avoid premature validation, remove errors once fixed, and use positive feedback.
  - Errors that appear only after submit drive abandonment.
  - Source: https://baymard.com/blog/inline-form-validation
- **Baymard, labels:** labels placed inside fields (placeholder-as-label) caused "major usability problems" in every test. Floating labels often handle errors poorly (https://baymard.com/blog/mobile-forms-avoid-inline-labels). Use persistent labels above the field.
- **Baymard, seals:**
  - Users trust *recognised* brands over technically stronger seals, and 49% had no preference.
  - Perceived security is mostly a "gut feeling" driven by how secure the page *looks*.
  - Source: https://baymard.com/blog/site-seal-trust
  - Implication: in Uganda, the recognisable marks are MTN MoMo and Airtel Money, UMRA and the licence number, not Norton or McAfee.
- **Sliders:**
  - Sliders are imprecise on touch screens and pose motor and keyboard barriers.
  - On a 300px track covering 1–100,000, one pixel is about 333 units.
  - Pair the slider with a numeric input.
  - Source: https://designsystem.maersk.com/updates/articles/2026-03-19-sliders/
- **Microcopy on high-risk forms:**
  - Reassure with microcopy (button labels, error text, tooltips).
  - Over-using security icons can look like spam or phishing.
  - State eligibility criteria, time to complete and next steps *before* the form.
  - Sources: https://powercommerce.com/blogs/growth-stories/designing-for-trust-on-high-risk-forms-microcopy-validation-and-security-cues-that-reassure-borrowers, https://www.siteimprove.com/blog/conversion-rate-optimization-for-financial-services-websites/
- **NerdWallet rating criteria:**
  - Points are given for "soft credit checks to pre-qualify … no fees, transparency of rates and terms."
  - Fewer points go to APRs above 36%.
  - Best-of 2025 required a 36% APR cap.
  - Source: https://www.nerdwallet.com/personal-loans/methodology
  - For an industry reviewer, transparency is a ranking factor, not just a compliance cost.
- **Prequalification research (NerdWallet UX case study):**
  - Users struggled to find the compare feature.
  - Trust in collecting sensitive data was a key theme.
  - Source: https://contra.com/p/oBX7ZY2g-research-for-modernization-of-the-personal-loan-prequalification

### 2.1 Dark patterns and enforcement (what to avoid)
- **"0% APR" or "no interest" claims while tips or donations push the true cost above 300%:** the CFPB sued SoLo Funds over this in 2024. The lender also forced the user to pick a pre-set "donation" option to proceed (https://www.consumerfinancemonitor.com/2024/05/29/cfpb-alleges-dark-patterns-in-suit-against-fintech-peer-to-peer-lender/). For Zenka: never call a loan free, and never use "tips", "service contributions" or pre-selected optional add-ons.
- **"Pre-approved" claims for offers that many users were then denied:** the FTC acted against Credit Karma over this (https://www.deceptive.design/cases/in-the-matter-of-credit-karma). For Zenka: never write "approved", "pre-approved" or "guaranteed" before underwriting.
- **Comparison tools that are paid ads disguised as objective rankings:** CFPB guidance covers this (https://www.consumerfinance.gov/about-us/newsroom/cfpb-issues-guidance-to-rein-in-rigged-comparison-shopping-results-for-credit-cards-and-other-financial-products).
- **Other anti-patterns seen in the lender audit:**
  - A floor rate in large type with "Additional fees apply" in a footnote (Bluevine).
  - Unlabelled big numbers ("$100B" badge, Happen).
  - Contradictory eligibility copy (Prosper's 600 versus 640).
  - Discount-inclusive headline rates (SoFi).
  - "As soon as" or "as little as" speed claims that depend on footnoted conditions (common to all).

---

## 3. Uganda context (needs legal confirmation)

> **All items below require confirmation by Ugandan counsel and UMRA.** Note that the Act was revised as **Cap. 61**, so section numbers differ between the 2016 print and the revised edition (https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money).

### 3.1 Tier 4 Microfinance Institutions and Money Lenders Act, 2016
Primary text: https://faolex.fao.org/docs/pdf/uga172004.pdf (also https://ulii.org/akn/ug/act/2016/18). Section numbers below are from the 2016 print.

- **s.78:** a money lender must be a company. **s.79(3):** the licence names the business name and address, and the lender may not trade "under more than one name." The site brand must match the licensed name, or a registered trading name; see UMRA GL 12(1) and 18.2 in 3.2.
- **s.85, required contract contents:** the contract must be written, signed and witnessed. It must show:
  - disbursement date
  - principal
  - "interest charged on the loan expressed in terms of a percentage per year"
  - security
  - borrower duties
  - mode of repayment
  - guarantorship
  - "the right to early repayment"

  **This means the site should express rates per year** (monthly can also be shown).
- **s.86:** compound interest and default-rate step-ups make a contract "illegal and unenforceable." After default, only simple interest is allowed.
- **s.87:** a receipt for *every* repayment, issued immediately.
- **s.89:** courts may reopen "harsh and unconscionable" transactions or excessive charges.
- **s.90 and the 2024 notice:** maximum interest for money lenders is **2.8% per month (33.6% per annum)**. Breach is an offence and may lead to licence cancellation and refunds (https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money, https://www.afriwise.com/blog/uganda-introduces-interest-rate-cap-for-money-lenders). Two questions need legal confirmation:
  - whether the cap applies to Zenka's licence category (it applies to money lenders, not NDMFIs or SACCOs, per ENS)
  - how the cap interacts with compounding: 2.5% per month amortised gives a 30% nominal rate but about 34.5% effective
- **s.91, money-lending advertisements:** a notice may contain the authorised address, any former address, whether the lender lends with or without security, and "the highest and lowest sums" offered. The scope for online ads needs confirmation.
- **s.92:** inducing borrowing by "false, misleading, or deceptive statement … or by a dishonest concealment of material facts" is an offence. Directors are personally liable, with up to 2 years' imprisonment.
- **s.96:** charging the borrower "costs, charges or expenses incidental to or relating to the negotiations for the granting of the loan is illegal", and such sums are recoverable. **Any "processing", "application" or "appraisal" fee is a high-risk item that needs counsel.**
- **s.68 (non-deposit MFIs):** NDMFIs must tell borrowers, *before* the loan, "the financial costs associated with the procurement and servicing of that micro-loan," and must keep borrower information confidential.

### 3.2 UMRA Digital Lending Guidelines for Tier 4 MFIs and Money Lenders (Jan 2024, Vol. 1)
Primary text: https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf

- **GL 9(3):** no access to the "customer contact list, frequent dialed contacts and phone messages" for e-KYC or collections. **GL 15.1(c):** no messages to contacts who were not party to the loan.
  - Website implication: state this publicly as a promise (see design idea #8).
- **GL 11(2):** show the business address on the digital channel. GL 11(1) requires at least one registered physical office.
- **GL 12(4), disclosures required before lending:**
  - "(a) charges and fees and the circumstances under which they may be imposed"
  - "(b) interest rate … and whether on a reducing balance or not"
  - "(c) total cost of credit which shall include the principal amount, interest, fees and charges"
  - "(d) the date on which … [amounts] are due"
  - "(e) customer complaint handling procedures"
- **GL 13.1:** an affordability check is required before lending.
- **GL 14:** a default penalty may not exceed half the initial interest. Total recoverable interest on a non-performing loan may not exceed the principal outstanding.
- **GL 15.1(f)–(g):** recovery-agent details must be sent to the borrower before contact. The list of empanelled agents is given at sanction.
- **GL 16.1:** e-receipts or instant messages for every transaction.
- **GL 17:** a complaints channel, resolution within **30 days**, and complaint records kept.
- **GL 19.1:**
  - (a) a summarised key-information document
  - (b) "fair, clear and transparent" information
  - (c) current product information "easily available at its websites"
  - **(d) disclose "at its websites, advertisements, promotional materials" that it is regulated**
  - (e) identify the licensed entity in all correspondence
  - (f) educate customers to keep their NIN secure
- **GL 20:** terms must highlight all fees, penalties and rates, and *explain how they are calculated and when they accrue*. Ask for at most one or two guarantor contacts, with electronic confirmation.
- **GL 21, false advertisements:** the following are prohibited:
  - claiming "an approval, benefits or qualities that it does not in fact have"
  - claiming "an approval, status, affiliation or connection that it does not in fact have"
  - "an inaccurate or incomplete representation as to the interest rate, costs or charges"
- **GL 22:** charges may not increase without consent. The interest rate may not change without UMRA's prior written approval.
- Reporting on enforcement and licence suspensions: https://www.monitor.co.ug/uganda/news/national/how-digital-lending-guidelines-will-work-4570246, https://www.monitor.co.ug/uganda/news/national/online-lenders-harassing-borrowers-risk-closure-4645060

### 3.3 Bank of Uganda Financial Consumer Protection Guidelines, 2011
- These apply to **BoU-regulated** providers (Tiers 1–3) and their agents (https://ugandabankers.org/?p=2068). They are not directly binding on a Tier 4 lender, but they are a useful benchmark and may matter for a bank partner.
- **Requirements:**
  - disclose the **total cost of credit**
  - provide a **Key Facts Document** before the loan
  - "display prominently standard fees and charges", including in promotional materials
  - a 10-day cooling-off period for certain loans
  - Sources: https://www.poverty-action.org/study/mystery-shopping-assessment-credit-cost-disclosures-uganda, https://fsdafrica.org/wp-content/uploads/2020/05/IPA-report-summary-08.05.20.pdf
- **IPA mystery-shopping evidence (2019):**
  - Only half of eligible shoppers were told the total cost of credit.
  - A KFD was shown on the first visit only 6% of the time.
  - "In no case was the total cost of credit printed more prominently than the interest rate."
  - Leading with total cost would differentiate Zenka (same IPA source).
- The official PDF (https://boiuganda.co.ug/documents/45276/816672/Consumer-Protection-Guidelines-June-2011.pdf) was blocked (403), so exact APR and advertising clause wording is unverified.

### 3.4 Data Protection and Privacy Act, 2019 (PDPO)
- Every data collector, processor or controller must **register with the PDPO and renew annually**. Consent is a central principle (https://eagle.co.ug/2026/08/19/over-500000-ugandan-firms-collect-personal-data-without-registration-pdpo/, https://captaincompliance.com/education/ugandas-data-protection-law/).
- **First criminal conviction (July 2025)** was against a digital lender, Nano Loans (the "Quickloan" app):
  - The charge was failure to register (s.29 DPPA and Reg. 15 of the 2021 Regulations).
  - The case also involved using loan data for debt-shaming, a purpose-limitation breach.
  - Source: https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/
- Cross-border storage needs documented legal basis and safeguards (https://privacymatters.dlapiper.com/2025/08/uganda-data-protection-regulator-clarifies-compliance-requirements-for-offshore-entities).
- **Website implications:**
  - show the PDPO registration number
  - a privacy notice in plain language
  - an itemised list of data collected and why
  - no contact-list harvesting

### 3.5 Device and network context
- About 22% of Ugandans actively use mobile internet, despite 96% 4G coverage (https://businesstimesug.com/ugandas-digital-leap-fast-connections-slow-adoption-gsma-report/).
- Data costs about UGX 2,000 per GB (https://www.monitor.co.ug/uganda/business/prosper/the-opportunity-in-cheaper-internet-5384884).
- Smartphones are roughly 34% of devices, and feature phones are 56% (https://pctechmag.com/2025/12/ucc-report-ugandas-digital-footprint-grows-modestly-in-q3-2025/).
- **Implications:**
  - Keep pages very light.
  - Do not require JS to read rates.
  - Offer a USSD or SMS path for feature-phone users, if the product supports one.
- **Benchmark:** the US lenders ship heavy pages. Best Egg's HTML alone has 61 `<script>` tags and Bluevine's has 66 (curl inspection, 2026-10-24). Do not copy that.

---

## 4. Recommended section-by-section structure for the Zenka marketing site

1. **Regulatory strip (thin, top of page):** "Zenka [Legal Name] Ltd is licensed by the Uganda Microfinance Regulatory Authority (UMRA), Licence No. [PLACEHOLDER]." Links to UMRA's register if one exists. Addresses GL 19.1(d)–(e).
2. **Hero:**
   - Plain headline about the job, e.g. "Borrow UGX 100,000 – 5,000,000 to your mobile money."
   - Subhead stating the rate in **per-year and per-month** form and the term range.
   - CTA **"Check what you can borrow"** or **"See your loan cost"**. Avoid "Get approved."
   - Under the CTA, say whether a credit bureau check happens and when: "Checking does not affect your credit record. We check your credit reference only if you choose to apply." Confirm with the CRB how inquiries are recorded.
3. **Loan cost calculator (the centrepiece):**
   - Inputs: an amount slider *plus* a numeric field, and term chips.
   - Outputs:
     - instalment and its frequency
     - **amount you receive on mobile money**
     - total interest
     - each fee (in UGX)
     - **total you repay**
     - rate per month and per year, and whether it is on a reducing balance
     - due dates
   - Optional expandable full repayment schedule.
   - Matches GL 12(4) and Best Egg's in-calculator fee disclosure.
4. **Representative example box,** static and dated: "Example as of [date]: UGX 1,000,000 for 6 months at 2.5% per month (30% per year nominal) on a reducing balance, no fees. 6 monthly payments of UGX 181,550. Total interest UGX 89,300. Total repaid UGX 1,089,300." Illustrative maths only; rates and fees are placeholders pending pricing and legal review.
5. **All fees table:** every possible fee or penalty, its amount, when it applies, and an explicit "we never charge" list (e.g. no prepayment penalty, no compound interest, default interest capped per GL 14). Flag s.96 on processing fees.
6. **How it works:** 4 steps, including repayment (Bluevine pattern):
   1. Check your cost.
   2. Apply with NIN and mobile money number.
   3. Review your Key Facts and accept.
   4. Get money on MTN MoMo or Airtel Money, then repay by mobile money, with a receipt for every payment.
7. **Who can apply (eligibility tiles, OnDeck pattern):** age, Ugandan national ID (NIN), active registered mobile money line, any income or business criteria, and what documents are needed.
8. **What we will never do (privacy and collections promises):** never read your contacts, SMS or call logs; never message your friends or family; recovery agents are named to you in advance; the PDPO registration number. Covers GL 9(3), GL 15.1 and the DPPA.
9. **Security explained:** concrete, verifiable statements (TLS, OTP on your registered line, how disbursement only goes to the line registered to your NIN, how to spot fake Zenka agents). Avoid generic padlock badges (see Baymard).
10. **If you have trouble repaying:** hardship contact, what happens on late payment, simple-interest-only rule, and the maximum recoverable amount. This is honest and rare.
11. **Complaints:** steps, channels (phone, WhatsApp, email, office address), a 30-day resolution commitment (GL 17), and escalation to UMRA with its contact details.
12. **FAQ, grouped:** Cost and fees · Eligibility · Credit reference · Mobile money disbursement and repayment · Early repayment (a statutory right under s.85(2)(h)) · Late payment · Data and privacy · Complaints.
13. **Footer:**
    - legal entity name, company registration number, UMRA licence number, PDPO registration number
    - physical address (GL 11) and contact details
    - links to the Key Facts Document (PDF and HTML), loan terms, privacy notice, fee schedule and complaints procedure
    - "Loans subject to assessment of your ability to repay"
    - "Rates as of [date]"
    - languages offered

---

## 5. Must-have compliance and disclosure elements (any regulated lender, generalised)

1. Legal entity name, licence or registration number, and regulator name on every page (header or footer) and in all ads. Brand name equals licensed or registered trading name.
2. Physical address and working contact channels.
3. Rate expressed **per year** (plus per month if marketed monthly), with the computation basis (flat or reducing balance) and the date it is valid from.
4. Representative example: amount, term, rate, every fee in currency, **amount received**, instalment × count, total repayable, total cost of credit.
5. Full fee and penalty schedule, with how each is calculated and when it accrues.
6. Total cost of credit at least as prominent as the rate. This goes beyond the IPA finding.
7. A Key Facts or summary document available *before* acceptance, downloadable.
8. Credit-check disclosure: what check, when, and its effect.
9. "Subject to affordability assessment; not guaranteed." No "approved", "pre-approved" or "guaranteed" before underwriting.
10. Right to early repayment and its cost (ideally zero).
11. Late payment consequences, including caps on default interest and no compounding.
12. Complaints procedure, timeline and regulator escalation route.
13. Privacy notice: data collected, purposes, sharing (CRB, mobile network operator), retention, rights, data-protection registration number, and no contact harvesting.
14. Collections conduct promise and how agents will identify themselves.
15. Receipts for every payment.
16. Accessibility: WCAG 2.2 AA (https://www.w3.org/TR/WCAG22/). Text alternatives for calculator outputs, zoom not disabled, targets at least 24×24 CSS px (SC 2.5.8).
17. Version and date on all disclosures, with a changelog. Rate or fee changes need customer consent and UMRA approval (GL 22).

---

## 6. Ten design ideas worth borrowing (with honest substitutes)

1. **"What lands on your phone" as the hero number:** show net disbursed in UGX next to the amount borrowed. Derived from Prosper, Happen and Upstart footnotes ("receive $9,101.00"), but promoted out of the footnote into the calculator.
2. **Fee line inside the calculator** (Best Egg): every UGX fee appears in the output, not in a footnote.
3. **Publish the average real rate** (Prosper's average funded APR; OnDeck's 53.2% and 59.8% average APRs): "Average rate paid by Zenka borrowers last quarter: X% per year." Only once real data exists. It is the honest substitute for customer counts.
4. **Date-stamped rates** (Happen "valid as of", SoFi "current as of").
5. **Eligibility tiles before the CTA** (OnDeck, Bluevine), so ineligible users do not waste time or data.
6. **Four-step how-it-works that includes repayment** (Bluevine), with mobile-money receipts shown as a mock SMS.
7. **Soft-check reassurance next to every CTA** (all US lenders), localised to Uganda's credit reference system and only if it is true.
8. **A "What we will never do" card** (original, driven by UMRA GL 9(3)/15.1 and the Quickloan case). This replaces testimonials as the main trust builder.
9. **Licence badge that links out:** replace award badges and Trustpilot with a licence-number block that links to the regulator's register, plus the PDPO registration. Verifiable trust, like Avant's state licence numbers and Happen's NMLS ID.
10. **Sample cost table instead of social proof:** a 3×3 grid of amount by term showing the total repayable, like Prosper's payment chart but in total-cost terms. Pair it with the slider-plus-numeric input (sliders alone are imprecise on touch, per the Maersk/NN/g-derived guidance).

**Honest substitutes for testimonials, counts and awards:**
- a transparent sample cost breakdown
- the licence number placeholder `[UMRA LICENCE NO. — TBC]` and the PDPO number
- a named physical office with opening hours
- a published complaints-handling time and, later, real complaint statistics
- a plain-language security explanation
- the full Key Facts PDF linked from the hero

---

## 7. Visual, motion, performance and accessibility notes

- **Typography seen:**
  - Geometric sans fonts dominate (Gordita at Best Egg, Cera Pro at Avant, Rethink Sans at Happen).
  - Avant uses all-caps headings, which hurts readability.
  - Source: HTML inspection of the URLs in section 1.
- **Colour:**
  - Deep navy or ink with one warm accent (Best Egg #092951 with #FFDC82 and #FF5649).
  - Teal and navy at Prosper (#007F86, #224759).
  - Saturated blue at Avant (#0d5bff).
  - The trend is calm dark base plus one warm "go" colour.
- **Zoom:** Best Egg's viewport allows zoom (`maximum-scale=2.0, user-scalable=yes`). Zenka should not set `maximum-scale` at all, so zoom is unrestricted (WCAG 1.4.4).
- **Motion:**
  - The pages could not be rendered, so motion is not observed.
  - Recommendation: number tweening on calculator outputs only, under 200ms, disabled under `prefers-reduced-motion`.
  - No auto-rotating carousels; Fundbox's rotating hero taglines are an example to avoid.
- **Performance:**
  - Script counts of 16–66 tags in the HTML alone (OnDeck 16; Best Egg 61; Bluevine 66).
  - Zenka target: static, server-rendered HTML; calculator under about 15 KB JS; system fonts or one subset WOFF2; total page under about 300 KB on first load. Important given UGX 2,000 per GB data and low smartphone share (section 3.5).
- **Mobile:**
  - Sticky bottom CTA.
  - `inputmode="numeric"` for amounts.
  - UGX formatting with thousands separators.
  - Optional Luganda and Swahili, or other local languages, for key disclosures. Needs product and legal decision.

---

## 8. Open questions for legal and product

1. Licence type (money lender vs NDMFI) determines whether the 2.8% per month cap (s.90 notice) and s.96 (no negotiation or processing charges) apply. Confirm.
2. Does the cap apply to the nominal or effective rate, and to fees?
3. Exact Key Facts Document format: does UMRA prescribe one?
4. Is there a public UMRA register URL to link the licence badge to?
5. How are CRB inquiries recorded for a "check your cost" flow? Is a soft check possible in Uganda?
6. Does s.91 restrict the *content* of online money-lending ads beyond the listed items?
