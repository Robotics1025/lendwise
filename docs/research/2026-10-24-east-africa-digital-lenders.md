# East Africa digital lenders: product research for Zenka (Uganda)

Date: 2026-10-24. Scope: digital lending product patterns in East Africa and similar mobile-money markets, plus Ugandan regulation. The goal is to design Zenka (UGX, web + Flutter app, disbursement and collection via Flutterwave to MTN MoMo and Airtel Money).

> **LEGAL DISCLAIMER.** Everything in sections 3 and 6 that concerns law or regulation is a product researcher's reading of public sources. It is **not legal advice**. Every rule marked ⚖️ **needs confirmation by a Ugandan lawyer** before it is built into the product. Several sources conflict, and the licensing status of digital lenders in Uganda has changed more than once since 2024.

How to read the evidence: **[P]** = primary source (statute, regulator guideline, lender's own listing or terms). **[S]** = secondary source (press, law-firm note, research summary). Where sources disagree, both are given.

---

## 0. Executive summary (the 12 things that matter most)

1. **Licence category decides pricing.** ⚖️ The 2.8%/month (33.6%/yr) interest cap applies to *money lenders* licensed by UMRA. It does not apply to SACCOs or non-deposit-taking MFIs ([ENSafrica](https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money) [S]). Bank-partnered telco products such as MoKash are regulated differently. Sources do not say whether fees count toward the cap ([Afriwise](https://www.afriwise.com/blog/uganda-introduces-interest-rate-cap-for-money-lenders) [S]). Decide this with counsel before setting any price.
2. **The cap date in the brief is wrong.** It is not from "2023 regulations". It is Legal Notice No. 21 of 2024, published in mid-November 2024 under the Tier 4 Act, Cap. 61 ([Eagle Online](https://eagle.co.ug/2024/11/18/govt-sets-2-8-as-maximum-interest-rate-for-money-lenders/), [ENSafrica](https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money) [S]).
3. **UMRA Digital Lending Guidelines (Jan 2024) are the main product spec** ([UMRA PDF](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf) [P]). Among other things, they ban reading contacts, call logs or SMS for e-KYC or collections (para 9(3)). They require full cost disclosure (para 12(4)), a key-information summary (para 19), and complaint resolution within 30 days (para 17). They cap default penalty interest at half the original interest (para 14). They ban contacting people in the borrower's contact list (para 15.1(c)).
4. **Disclose a single total-repayable number before acceptance.** UMRA requires the "total cost of credit … inclusive [of] fees" ([UMRA Consumer Protection Guidelines 2019, para 8(4)(g)](https://umra.go.ug/wp-content/uploads/2023/04/FINANCIAL-CONSUMER-PROTECTION-GUIDELINES-FINAL-TWO.pdf) [P]). CGAP evidence shows this improves outcomes ([CGAP](https://cgap.org/node/3477) [S]).
5. **No compound interest, and no rate rise on default.** A contract that has either is "illegal and unenforceable" ([Tier 4 Act 2016, s.86](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]).
6. **Debt shaming is the industry's defining scandal.** Kenya regulated it in 2022 ([People Daily](https://peopledaily.digital/business/digital-lenders-dealt-a-blow-in-new-cbk-regulations) [S]). In July 2025 Uganda recorded its first data-protection conviction against a loan app ([LexAfrica](https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/) [S]). Trust is Zenka's main competitive asset.
7. **Users pick a lender for speed and easy repayment, not price** ([IPA/UCC Uganda survey 2021](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf) [P-research]). Zenka should therefore compete on speed and ease, and treat honest pricing as a requirement rather than the main selling point.
8. **Plain SMS reminders before the due date work.** In Uganda they raised on-time repayment by 7–9%, an effect comparable to a 25% interest cut ([Cadena & Schoar, NBER w17020](https://www.nber.org/papers/w17020) [P-research]).
9. **Let borrowers choose their own due date.** Tala reports that this feature cut collections and support volume enough to lay off 28 operations staff ([TechCabal](https://techcabal.com/2025/04/16/tala-layoffs-kenya/) [S]).
10. **Smartphone ownership in Uganda is only about 17%** ([GSMA 2026](https://www.gsma.com/solutions-and-impact/connectivity-for-good/mobile-for-development/wp-content/uploads/2026/02/How-the-Mpola-Mpola-device-financing-scheme-supports-MTN-Ugandas-digital-inclusion-strategy.pdf) [P-research]). The app has to be data-light, and USSD and SMS fallbacks should be planned from the start.
11. **Google Play bans contacts, photos, precise location and similar permissions for loan apps.** It also requires the store listing to show the maximum APR and a representative example ([Google Play policy](https://support.google.com/googleplay/android-developer/answer/9876821) [P]).
12. **Uganda's regulatory direction is getting tighter.** Parliament (COSASE) questioned BoU about digital borrowers in September 2026 ([Monitor](https://www.monitor.co.ug/uganda/news/national/cosase-grills-bou-over-safeguards-for-digital-borrowers-5586998) [S]). The Finance ministry said in August 2026 that it is considering stronger regulation of digital lending ([Monitor](https://www.monitor.co.ug/uganda/news/national/govt-moves-to-tighten-regulation-of-digital-lenders-as-financial-inclusion-rises-5561784) [S]). Build for stricter rules than exist today.

---

## 1. Competitor and comparable product notes

### 1.1 Tala (Kenya and others)
- **Pricing disclosure:** Tala's credit line charges 0.3%–0.6% interest per day, which it states as an APR of 109.5%–219%. Pricing is risk-based ([Business Radar citing tala.co.ke](https://businessradar.co.ke/?p=2925) [S]). Older listings describe a one-time fee of 5–33% of principal instead ([unitQ](https://www.unitQ.com/unitq-scorecards/tala/) [S]). The model has changed over time.
- **Disclosure UX:** Tala says customers "can see their fee before accepting a loan and throughout the loan term", and that fees "do not roll over or compound" ([Tala responsible lending](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly) [P]).
- **Limit growth:** "When you stick with Tala, your limits go up and your fees go down." Performance-based pricing goes as low as 0.3%/day ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly) [P]). On-time repayment builds the limit ([unitQ](https://www.unitQ.com/unitq-scorecards/tala/) [S]).
- **Flexible due date:** A 2022 feature lets users set their own due dates and repayment schedules. Tala credits it with fewer collections and fewer support contacts ([TechCabal 2025](https://techcabal.com/2025/04/16/tala-layoffs-kenya/) [S]).
- **Collections stance:** "We will never, under any circumstances, call a customer's family or friends." Agents work under a zero-tolerance policy ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly) [P]).
- **Trust content:** An in-app Learn Center and financial coaching ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly) [P]).
- **Data:** Historically the app read M-Pesa SMS to verify identity and assess creditworthiness ([unitQ](https://www.unitQ.com/unitq-scorecards/tala/) [S]). ⚖️ In Uganda, UMRA para 9(3) bans reading phone messages for e-KYC or delinquency management, so Zenka must not copy this.

### 1.2 Branch (Kenya, Nigeria, India)
- New borrowers start small (up to KSh 1,000) and grow their limit through repayment. Scoring uses a proprietary model built on 2,000+ phone data points, and early versions also used Facebook data ([Kenyans.co.ke](https://www.kenyans.co.ke/node/28769) [S]).
- Branch's store listing advertises **no late fees, no rollover fees and no origination fees**. Terms run 4–68 weeks, and the minimum repayment period is 60–62 days, as Google Play requires ([interceptd listing](https://index.interceptd.com/detail/app/com.branch_international.branch.branch_demo_android), [branch.co](https://branch.co/download/gw5uif) [S/P]).
- Repayment goes through an M-Pesa Paybill, and someone else can repay on the borrower's behalf ([Kenyans.co.ke](https://www.kenyans.co.ke/node/28769) [S]). The equivalent for Zenka is a merchant code that friends or family can pay into.
- Older pricing was criticised: annualised rates of 156–348% were reported in 2019–2021 coverage ([Business Daily](https://www.businessdailyafrica.com/bd/news/cbk-bars-digital-mobile-lenders-from-crb-listing-2286988) [S]).

### 1.3 M-KOPA (Kenya, Uganda, Nigeria, Ghana)
- Pay-as-you-go smartphone financing with daily micropayments via mobile money. The phone locks automatically if payments stop, so there is no repossession ([GSMA case study](https://www.gsma.com/mobilefordevelopment/wp-content/uploads/2022/04/M-KOPA-Applying-the-pay-as-you-go-model-to-smartphones-in-Africa.pdf) [P-research]).
- In Uganda it partnered with MTN in 2022. Customers pay daily, weekly or monthly and get 50 MB of free data per day ([MTN Uganda](https://www.mtn.co.ug/?p=117092) [P]). M-KOPA Uganda reports more than UGX 1 trillion in credit unlocked, plus cash loans and hospital insurance for existing customers ([M-KOPA newsroom](https://www.m-kopa.com/newsroom/m-kopa-uganda-unlocks-over-ugx-1-trillion-in-credit-and-launches-new-upgrade-benefits) [P]).
- **Lessons for Zenka:** let people pay in small amounts at any time, show progress toward "paid off", and make "upgrade" benefits the reward for good repayment.

### 1.4 Fido (Ghana and Uganda)
- **Licensing claims:** Bank of Ghana, Bank of Uganda and NCR South Africa. Fido also claims ISO 27001 ([App Store listing](https://apps.apple.com/za/app/id6444769993) [P]).
- **KYC:** a one-time sign-up with a valid ID (NIN or Ghana Card) and an address, age 18+, then a "Fido Score" assessment. Reviewers complain of verification pending for 4 days ([App Store](https://apps.apple.com/za/app/id6444769993) [P]).
- **Pricing disclosure:** Fido states a maximum APR of 36%, terms of 90–365 days, and a worked representative example. The example's numbers do not add up internally ([App Store](https://apps.apple.com/za/app/id6444769993) [P]). **Lesson:** representative examples must be computed by code and tested.
- **Uganda repayment:** in the app ("Pay Back"). Airtel: `*185*9#`, Merchant ID 4312373. MTN: `*165*4*4#`, merchant code `fido1`. A quick USSD pay code `*284*300#` is also listed ([App Store](https://apps.apple.com/za/app/id6444769993) [P]). This is the pattern Zenka should copy: one in-app pay button plus published merchant codes for both networks.
- **Anti-fraud messaging:** "Never pay deposits to agents", "Don't use a mobile money number that isn't yours", "Don't apply on someone else's behalf" ([App Store](https://apps.apple.com/za/app/id6444769993) [P]).
- **Fido Score:** a visible credit score that rises when the user pays bills or buys airtime in the app, and "unlocks improved offerings" ([FMO](https://future-minded.fmo.nl/future-of-finance-2025/loans-in-seconds) [S]).
- Reviews (3.0★ from 45 ratings) cite slow verification, high interest and crashes ([App Store](https://apps.apple.com/za/app/id6444769993) [P]).

### 1.5 Numida (Uganda, SME working capital)
- **Eligibility:** a business with proof of ownership, a National ID (or passport or driving permit), and a mobile money number registered in the applicant's own name ([EWB Ventures](https://www.ewb.ca/ventures/numida-technologies) / [Observer](https://observer.ug/?p=37627) [S]).
- **Process:** apply in the app with business details and photos. Staff follow up, and a combined automated and human review decides within 72 hours (more recent reports say 24 hours). Returning clients are often approved instantly ([PromptLoop](https://www.promptloop.com/directory/what-does-numida-do), [AllAfrica 2026](https://allafrica.com/stories/202603250293.html) [S]).
- **Product:** 30-day working capital loans, historically UGX 200k–10m ([TechCabal 2022](https://techcabal.com/2022/09/28/ugandan-fintech-numida-raises-12-3-million-pre-series-a/) [S]). A 2026 report cites a flat 10% fee ([AllAfrica](https://allafrica.com/stories/202603250293.html) [S]).
- **Engagement loop:** borrowers log daily sales and expenses in the app, and later loans are disbursed automatically. Consistent use earns larger loans and better terms ([PromptLoop](https://www.promptloop.com/directory/what-does-numida-do) [S]).
- **Lessons:** a light bookkeeping feature doubles as risk data the user provides with consent. A human check on the first loan is acceptable for larger SME amounts.

### 1.6 MTN MoKash (Uganda; MTN with partner bank)
- Loans of UGX 3,000–1,500,000 with a **9% "facilitation fee"** and a 30-day term. If unpaid, the loan **auto-extends another 30 days at a further 9%** ([MTN Uganda FAQ](https://www.mtn.co.ug/?p=129534) [P]). The bank has said "We do not charge interest" ([Business Daily 2017](https://www.businessdailyafrica.com/bd/corporate/companies/cba-eyes-uganda-mobile-users-with-m-shwari-replica-mokash-2123438) [S]).
- Eligibility depends on time on the network (3–6 months) and MoMo activity ([MTN FAQ](https://www.mtn.co.ug/?p=129534) [P]; [UNCDF](https://www.uncdf.org/article/1675/three-months-down-the-road-the-story-of-mokash-in-uganda-migration) [S]). Access is via USSD `*165*5#`.
- MoKash is the market leader. Of Ugandan mobile-loan users surveyed, the majority had used MoKash, followed by Airtel Wewole ([IPA/UCC 2021](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf) [P-research]).
- **Lessons:** this is the benchmark users know. Labelling the charge a "fee" rather than "interest", plus automatic rollover, is exactly the pattern CGAP warns makes total cost unclear. ⚖️ A UMRA money lender probably cannot copy it, because of the cap and because Act s.86 bans raising the cost on default.

### 1.7 Airtel Money loans (Wewole and partners)
- Wewole: UGX 8,000–500,000 with no collateral or savings required. Fees could not be verified from an official source ([Dignited](https://www.dignited.com/97102/9-platforms-to-get-quick-collateral-free-loans-in-uganda/) [S]).
- Housing Finance Bank and YABX "Quick Loan": register via `*185*7*10#`. A loan is offered when a transaction fails for lack of funds, with 15 days to repay ([Housing Finance](https://www.housingfinance.co.ug/airtel-mobile-commerce-uganda-limited-amcul-and-housing-finance-bank-uganda-partner-to-launch-quick-loan/) [P]).
- Letshego "LetsGo Pesa" on Airtel Money: UGX 20,000–700,000 ([Letshego 2024](https://www.letshego.com/sites/default/files/u547/August%202024%20-%20Letshego%20Uganda%20and%20Airtel%20Money%20partner%20for%20easy%20access%20to%20micro%20loans%20FINAL%20RELEASE%20.pdf) [P]).
- **Market size:** mobile-money borrowing in Uganda reached UGX 2.75 trillion in the year to December 2025 ([Monitor, Aug 2026](https://www.monitor.co.ug/uganda/news/national/govt-moves-to-tighten-regulation-of-digital-lenders-as-financial-inclusion-rises-5561784) [S]).

### 1.8 Other Uganda app lenders and the illegal-app problem
- UMRA published a list of **59 illegal loan apps** in 2024, including Flypesa, Banana App, Loango, Boom Loan, Mpacash and Cashpulse. It takes complaints at complaints@umra.go.ug ([Pulse Uganda](https://www.pulse.ug/story/government-names-59-illegal-online-loan-apps-to-avoid-2024090308211359663), [Eagle](https://eagle.co.ug/2024/08/16/govt-issues-list-of-illegal-online-lending-apps-traumatizing-ugandans/) [S]).
- Borrowers report nonstop calls, threats, and contact lists added to WhatsApp groups to shame them ([nymynet](https://nymynet.com/quick-loan-apps-in-uganda-hidden-dangers-data-risks-harassment/) [S, blog]). Parliament's Deputy Speaker demanded action in December 2024 after being threatened himself ([Eagle](https://eagle.co.ug/2024/12/19/tayebwa-demands-govt-action-on-harassment-by-online-money-lending-apps/) [S]).
- **Quickloan / Nano Loans:** the director made a WhatsApp video with a borrower's photo and threatened TikTok exposure. This led to the PDPO's **first criminal conviction** under the DPPA in July 2025 ([LexAfrica](https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/), [Michalsons](https://www.michalsons.com/blog/case-study-quickloan-privacy-violation-in-uganda/79120) [S]).
- A digital money lender was remanded over a UGX 60,000 loan ([Monitor](https://www.monitor.co.ug/uganda/news/national/digital-money-lender-remanded-over-shs60-000-loan-5017638) [S]).

### 1.9 FairMoney (Nigeria)
- AI analysis of bank records plus BVN validation. A hands-on review found permission requests for geolocation, contacts, SMS, installed apps, storage and calendar ([TheCondia](https://thecondia.com/fairmoney-loan-app-review/) [S]). This is the data-maximal model Zenka must avoid.
- Pricing was criticised as "arbitrary" (10–30% per month in 2022) ([Nairametrics](https://nairametrics.com/2022/08/03/review-fairmoney-offers-quick-loans-but-with-arbitrary-interest-rates/) [S]). Reviews praise speed but complain about transparency and "aggressive debt recovery" ([brands.ng](https://brands.ng/fairmoney-review-2026-what-users-need-to-know/) [S]).

### 1.10 Carbon (Nigeria)
- The store listing gives loans of ₦10k–₦1m over 61 days to 12 months, a **max APR of 195%**, and a worked example: ₦1m over 12 months at 4.5%/month = ₦1.54m total, APR 54%. It states a late fee of 0.0333%/day and "no hidden fees" ([App Store](https://apps.apple.com/app/id1494856668) [P]).
- Limits grow with on-time and early repayment and with app usage ([App Store](https://apps.apple.com/app/id1494856668) [P]). New users reportedly start at ₦5k–20k ([brands.ng](https://brands.ng/?p=1904) [S]).

### 1.11 Kuda (Nigeria; overdraft rather than loan)
- An overdraft limit is shown in the app once the user qualifies, based on account activity rather than salary. Daily interest of 0.3%–0.8%. The user must repay at least 20% plus interest every 30 days, with 15 days' grace and a monthly statement ([Kuda blog](https://www.kuda.com/blog/the-new-kuda-overdraft/), [Kuda help](https://help.kuda.com/en/articles/8954765-overdraft-terms-explained) [P]).
- **Lesson:** a minimum-payment schedule with grace and statements is a gentler structure than a single bullet repayment.

### 1.12 Safaricom M-Shwari and Fuliza (Kenya reference)
- **Fuliza** is opted into via USSD `*334#` and is drawn automatically when the balance is short. **Incoming M-Pesa funds auto-repay** the balance. Fees are a 1% access fee plus a daily maintenance fee. Limits come from transaction frequency and value and from repayment of other Safaricom loans ([People Daily](https://peopledaily.digital/business/how-safaricom-sets-fuliza-limits/amp), [Business Daily](https://www.businessdailyafrica.com/bd/markets/kenyans-borrow-sh629bn-from-fuliza-as-digital-overdraft-gains-5256022) [S]).
- **M-Shwari** has a key facts document: a 30-day term, then 7.5% on the unpaid balance on day 31 ([NCBA KFD](https://ke.ncbagroup.com/wp-content/uploads/2019/11/M-Shwari-Key-Facts-21-June-23.pdf) [P]).
- **Lesson:** auto-debit from incoming wallet funds is only possible for the wallet operator. A third-party lender like Zenka cannot do it through Flutterwave collections (see 4.3).

---

## 2. Research evidence (CGAP, IPA, FSD, academic)

| Finding | Source |
|---|---|
| Tanzania, 20M+ digital loans: ~20% defaulted and ~40% repaid late, so fewer than 60% were on time. First loans under ~$5 defaulted at nearly 40%. About 3% of borrowers paid average APRs above 700% | [CGAP "How Regulators Can Foster More Responsible Digital Credit"](https://cgap.org/node/3477) [S] |
| CGAP recommends showing price and key terms **before acceptance** and making a terms summary **opt-out rather than hidden**. It also recommends discounts for early repayment and longer first loans for borrowers who struggle | [CGAP](https://cgap.org/node/3477) [S]; [CGAP "Finding Win-Win"](https://cgap.org/node/2711) [S] |
| Kenya and Tanzania surveys: about half of borrowers repaid late. In Tanzania about a quarter reported unexpected fees or not understanding costs | [CGAP digital credit insights](https://www.cgap.org/research/infographic/digital-credit-revolution-insights-kenya-and-tanzania), [CEGA](https://cega.berkeley.edu/article/where-are-we-now-6-years-after-the-first-digital-consumer-credit-product-launched/) [S] |
| CGAP, Busara and Jumo SMS experiments in Kenya: the way an offer is communicated changes borrower behaviour | [CGAP "Finding Win-Win"](https://cgap.org/node/2711) [S] |
| **Uganda, IPA and UCC (2020 survey, published March 2021):** 28% of digital-finance users had used a mobile loan. MoKash and Airtel Wewole dominate. **Speed of disbursement and ease of repayment drive provider choice more than price.** 54% learn the loan cost from an on-phone notice before the transaction. 19% hit "unexpected or unclear charges" and 11% had "difficulty using shortcode menu or app". 61% of people with a problem took no action, and only 40% of those who complained got it resolved | [IPA/UCC Uganda Consumer Protection in Digital Finance Survey](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf) [P-research] |
| **Uganda SMS reminder RCT:** plain reminders before the due date raised on-time payment 7–9% and cut lateness by about 2 days a month, an effect similar to a 25% interest cut, at almost no cost | [Cadena & Schoar NBER w17020](https://www.nber.org/papers/w17020); [Cenfri](https://cenfri.org/research-paper/remembering-to-pay-reminders-vs-financial-incentives-for-loan-payments/) [P-research] |
| Default-recovery RCT (sub-Saharan Africa): instalment plans and "eligible for future credit" messages tested against generic reminders for borrowers 90–150 days overdue | [IPA](https://poverty-action.org/helping-borrowers-recover-loan-default-evidence-digital-credit-sub-saharan-africa); [CEGA](https://cega.berkeley.edu/research/a-second-chance-at-financial-inclusion-the-impact-of-repayment-plans-and-incentives-on-delinquent-digital-credit-borrowers) [P-research] |
| FSD Uganda and FSD Africa mystery shopping (2020) found gaps in how lenders disclose total credit cost and interest rates | [FinDev Gateway](https://www.findevgateway.org/paper/2020/05/strengthening-effectiveness-ugandas-consumer-protection-framework) [S] |
| An unverified secondary report attributes to FSD Uganda (2023) a finding that over 45% of digital borrowers took several loans within a month | [Business Times UG](https://businesstimesug.com/ugandas-growing-debt-culture-in-the-digital-age/) [S, treat with caution] |
| Kenya's competition regulator required total charges to be shown before disbursement, modelled on mobile money price display. Price awareness improved | [CGAP](https://cgap.org/node/2973) [S] |

Gap: I did not find MicroSave (MSC) material specific to digital credit UX through search. The IPA and CGAP studies above cover the same ground.

---

## 3. Uganda regulatory map ⚖️ (all items need lawyer confirmation)

### 3.1 Licensing
- **Tier 4 Microfinance Institutions and Money Lenders Act, 2016 (Act 18 of 2016; now cited as Cap. 61).** A money lender must be an incorporated company with a money-lending licence (ss.78–80). Lending without a licence, or under a name or address other than the licensed ones, is an offence (s.84) ([Act PDF](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]; [Monitor on s.78/79](https://www.monitor.co.ug/uganda/business/markets/moneylenders-go-to-court-over-governing-law-1730624) [S]).
- **UMRA Digital Lending Guidelines, Vol. 1 (January 2024).** These require a licence specifically for digital credit business (para 4(1)). The application must include the ICT system, channels, product terms, the AML/CFT policy, the data protection policy, the **pricing model**, the credit policy, a code of ethics, and a **certificate under the Data Protection Act 2019** (para 4(7)). Licensed digital credit providers are published on UMRA's website (para 5(4)) ([UMRA PDF](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf) [P]).
- **Licensing status is unclear.** On 30 January 2024 the State Minister for Microfinance directed UMRA to **stop licensing online money lenders** "until further study" ([Monitor](https://www.monitor.co.ug/uganda/news/national/govt-suspends-licensing-of-online-money-lenders-4509198) [S]). The guidelines were published in March 2024. By May 2024 UMRA was warning *licensed* digital lenders that they risked revocation ([Monitor](https://www.monitor.co.ug/uganda/news/national/online-lenders-harassing-borrowers-risk-closure-4645060) [S]), which implies some licensing was happening. **Current status (October 2026) is unverified.** Confirm with UMRA or counsel before launch.
- Licences run for a calendar year, and renewal is due at least 90 days before expiry ([UMRA](https://umra.go.ug/service/regulation/) [P]).
- **Bank route.** Fido claims a BoU licence, and MoKash and Wewole run through partner banks. BoU-supervised lenders must give key information plus **three days to review agreements** (BoU testimony to COSASE, [Monitor Sep 2026](https://www.monitor.co.ug/uganda/news/national/cosase-grills-bou-over-safeguards-for-digital-borrowers-5586998) [S]). ⚖️ A strategic decision for counsel: UMRA money lender, MFI, or partnership with a BoU-licensed bank.

### 3.2 Interest rate cap
- **Legal Notice No. 21 of 2024** sets the maximum at **2.8% per month (33.6% per year)** for money lenders. It was published around 8–15 November 2024 (sources differ). Charging above the cap is an offence: a fine of up to UGX 1M, plus possible licence cancellation and refund of the excess ([ENSafrica](https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money), [Eagle](https://eagle.co.ug/2024/11/18/govt-sets-2-8-as-maximum-interest-rate-for-money-lenders/), [Afriwise](https://www.afriwise.com/blog/uganda-introduces-interest-rate-cap-for-money-lenders) [S]; power under s.90 of the 2016 Act [P]).
- **It does not apply** to SACCOs or non-deposit-taking MFIs ([ENSafrica](https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money) [S]).
- **Open question:** do fees count? The notice refers to interest on principal. No source confirms whether fees are inside or outside the cap ([Afriwise](https://www.afriwise.com/blog/uganda-introduces-interest-rate-cap-for-money-lenders) [S]). However, Act s.89 lets a court reopen a transaction where "expenses, inquiries, fines, bonus, premium, renewals or any other charges" are excessive ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]). Moving price into "fees" to get around the cap is a legal risk. **Recommendation:** build the pricing engine so that all-in cost (interest plus fees) at 2.8%/month or below is a configurable hard limit until counsel rules.
- Lenders say the cap is below the 4–12% monthly market rate and some have scaled back ([Observer](https://observer.ug/news/inside-the-fight-over-loans-interest-rate-cap/), [EPRC](https://eprcug.org/blog/interest-rates-cap-reform-is-a-double-edged-sword/) [S]). This matters for unit economics. Short tenors at small sizes may not be viable.
- **UMRA guidelines para 22(2):** a digital credit provider **may not change its interest rate without UMRA's prior written approval** ([UMRA PDF](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf) [P]). Pricing changes therefore need a compliance workflow, not just a configuration change.

### 3.3 Contract form and interest mechanics (Tier 4 Act 2016)
- **s.85:** the contract must be in writing, signed by lender and borrower, and **witnessed by a third party**. It must show the disbursement date, principal, **interest expressed as a percentage per year**, security, borrower duties, mode of repayment, guarantorship, and the **right to early repayment** ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]). ⚖️ How to satisfy "signed" and "witnessed" in an app (Electronic Transactions Act and Electronic Signatures Act) is for counsel. This is a key open question.
- **s.86:** a contract that provides for **compound interest**, or for an **increase in the rate because of default**, is illegal and unenforceable. After default, only **simple interest** on the overdue sum may be charged ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]).
- **s.87:** a receipt must be issued **immediately after each repayment**, and records must be kept of disbursement date, principal, rate, and each repayment ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]).
- **s.89:** courts can reopen "harsh and unconscionable" transactions ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]).
- **s.92:** false or misleading inducement to borrow is an offence. Directors are personally liable, with up to 2 years' imprisonment ([Act](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf) [P]).

### 3.4 UMRA Digital Lending Guidelines 2024: product-relevant paragraphs [P]
Source: [UMRA PDF](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf)
- **3(2):** no taking of deposits in any form. Avoid "savings lock" features unless separately licensed.
- **9(2):** customer data may not be shared without consent. **9(3): no software access to the contact list, frequently dialled contacts or phone messages for e-KYC or delinquency management.**
- **10 and 10.2:** report positive and negative data to UMRA's credit reference mechanism, within 30 days. Consent goes in a loan-agreement clause.
- **11:** at least one registered physical office, and **the business address must be shown in the app**.
- **12(1):** if the app name differs from the company name, the trading name must be registered. **18.2:** the trade name must reflect the licensed company name. **18.3:** no duplicate apps offering the same product.
- **12(4):** before lending, disclose (a) charges and fees and when they apply, (b) the interest rate and whether it is on a reducing balance, (c) the **total cost of credit (principal + interest + fees + charges)**, (d) the due date for all amounts, and (e) the complaints procedure.
- **13.1:** take reasonable steps to assess **ability to repay** before lending.
- **14:** default penalty interest **≤ ½ the initial interest**. The total recoverable on a non-performing loan is limited to principal at the date it became non-performing plus contract interest **not exceeding that principal** (a form of "in duplum" rule).
- **15.1:** collections may not use threats, obscene language, or **calls or messages to contacts who are not party to the loan**, nor any harassment. Assigned recovery agent details must be sent by SMS or email **before** the agent makes contact. The list of approved agents must be given **when the loan is sanctioned**.
- **16.1:** an e-receipt or instant message for every transaction.
- **17:** a complaints channel that is communicated to customers, resolution **within 30 days**, and a record of every complaint and its outcome.
- **19.1:** a **summarised key-information document**. Show in all channels that the lender is **regulated by UMRA**, put the licensed identity on all correspondence, and educate customers to keep their NIN secure.
- **20(1)–(2):** terms must highlight fees, penalties and rates, and explain **how and when** they are calculated and accrue. **20(3):** ask for **only one or two guarantor contact numbers**, and confirm each guarantor electronically with evidence.
- **21:** no misleading ads, including incomplete statements of rate or cost.
- **22(1):** no increase in charges or limits, or change of terms, **without customer consent**.
- **24.1:** verify customer identity.

### 3.5 UMRA Financial Consumer Protection Guidelines for Tier 4 (2019) [P]
Source: [UMRA PDF](https://umra.go.ug/wp-content/uploads/2023/04/FINANCIAL-CONSUMER-PROTECTION-GUIDELINES-FINAL-TWO.pdf)
- **"Total cost of credit"** means all interest, fees, charges and commissions over the life of the loan (definitions).
- **6(1)(b):** bans aggressive practices, humiliation, concealing material facts in **font below 10 point** or complex language, sharing data without consent, and **reckless lending**. Reckless lending includes failing to assess understanding, repayment history, means and obligations, or lending that would cause **over-indebtedness**.
- **6(2):** before purchase, explain in plain language, provide a **key facts document**, provide the T&Cs, and state early-termination charges.
- **6(5):** a guarantor must be told **in writing** of the liability and advised to seek legal advice.
- **6(6):** a **3-working-day cooling-off right**, with a fee of at most 5%. It applies only to loans of **UGX 3M or more and at least 1 year** long. Two loans within two weeks count as one. Most Zenka nano-loans will fall outside it.
- **6(7):** loan statements, at an agreed frequency and channel.
- **6(8):** **30 days' notice** before changes to T&Cs, fees or rates.
- **6(9):** recovery costs must be reasonable and itemised. **Never pursue third parties who have not signed a guarantee.**
- **8(1):** information in **plain English or another official language**. Give an oral explanation in the consumer's language where needed, with third-party countersignature. **Disclosures in the consumer's preferred official language.** Show "regulated by UMRA" everywhere.
- **8(4):** state the term, early-termination consequences, fixed or variable, and that the **default interest rate is lower than the loan rate**. **No compounding.** **Disclose the total cost of credit including fees.**
- **8(6):** ads that mention an interest rate must show the **total cost of credit, more prominently** than the rate, and say whether the rate is per month or per annum.
- **9:** acknowledge complaints by SMS (unless resolved within 3 business days), give a **final response within 2 weeks**, tell the customer how to escalate to UMRA, never retaliate against a complainant, and file annual complaint reports. (This 2-week standard is stricter than the 30 days in the 2024 guidelines. ⚖️ Design for 14 days.)

### 3.6 Data Protection and Privacy Act 2019 (DPPA) and Regulations 2021
- **Registration with the PDPO** (under NITA-U) is mandatory for collectors, processors and controllers in Uganda, and for those outside Uganda processing Ugandan citizens' data (Reg. 13) ([DLA Piper](https://www.dlapiperdataprotection.com/?c=UG&t=law) [S]). The UMRA licence application also needs a DPPA certificate ([UMRA 4(7)(s)](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf) [P]).
- **Core rules:** consent, specific purpose, collection directly from the data subject, notice of recipients, minimisation and retention limits. **Financial information is "special personal data" (s.9).** Cross-border transfer needs equivalent protection or consent (s.19). Security safeguards apply (s.20). **Breaches must be reported to the PDPO "immediately"** (s.23, Reg. 33), and annual breach reports filed ([DLA Piper](https://www.dlapiperdataprotection.com/?c=UG&t=law) [S]). Some secondary sources say 72 hours ([Captain Compliance](https://captaincompliance.com/education/ugandas-data-protection-law/) [S]). ⚖️ Treat it as "immediately".
- **Penalties:** fines up to 245 currency points, up to 2% of turnover for corporations, and up to 10 years' imprisonment ([DLA Piper](https://www.dlapiperdataprotection.com/?c=UG&t=law) [S]). These figures need verification.
- Direct marketing must stop on request. The Electronic Transactions Act requires an opt-out for unsolicited commercial messages ([DLA Piper](https://www.dlapiperdataprotection.com/?c=UG&t=law) [S]).
- **Hosting:** Flutterwave, cloud hosting and any KYC vendor are processors, and possibly involve cross-border transfer. ⚖️ They need data processing agreements and an s.19 assessment.

### 3.7 Bank of Uganda and payments
- **National Payment Systems Act 2020** (in force September 2020), with NPS Consumer Protection Regulations and Agents Regulations 2021 ([NPS Act](https://www.bills.parliament.ug/attachments/Act%20No.%2015%20The%20National%20Payment%20Systems%20Act,%202020.pdf) [P]; [BoU newsletter Oct 2025](https://www.bou.or.ug/bouwebsite/bouwebsitecontent/FinancialInclusion/Financial-Inclusion-Newsletter/2025/Financial-Inclusion-Newsletter-October-2025.pdf) [P]). This regime governs MTN, Airtel and Flutterwave, not Zenka directly. Zenka inherits their rules on reversals, limits and KYC tiers. The older **BoU Mobile Money Guidelines 2013** have been superseded by the Act ([Kakuru Advocates](https://kakuruadvocates.co.ug/blogs/consumer-protection-payment-service-users) [S]).
- Identity verification is required for transactions of UGX 1M or more (Agents Regulations reg. 7(h)) ([Monitor](https://www.monitor.co.ug/uganda/business/finance/bou-issues-new-rules-for-mobile-money-transactions--4596110) [S]).
- **BoU loan Key Facts Document template** ([BoU KFD Loans 2020](https://bou.or.ug/bouwebsite/bouwebsitecontent/FinancialInclusion/Key-fact-documents/KFD_Loans_August-22-2020.pdf) [P]). A useful format to mirror even under UMRA. It states a 10-working-day cooling-off for bank loans of UGX 3M+ and 1yr+.

### 3.8 Platform rules (non-statutory but binding in practice)
- **Google Play Financial Services policy:** the listing must show minimum and maximum repayment period, maximum APR (interest + fees, annualised), and a representative total-cost example. **No loans requiring full repayment in 60 days or less.** Banned permissions: READ_CONTACTS, READ_EXTERNAL_STORAGE, READ_MEDIA_IMAGES/VIDEO, ACCESS_FINE_LOCATION, READ_PHONE_NUMBERS, QUERY_ALL_PACKAGES ([Google Play](https://support.google.com/googleplay/android-developer/answer/9876821) [P]). Uganda was not on Google's country-declaration list in the sources found ([CM Advocates](https://cmadvocates.com/blog/google-set-to-ban-unlicensed-mobile-loan-apps-on-play-store-in-new-developer-program-policy/) [S]). Check the Play Console.
- ⚠️ **Product conflict:** the **60-day minimum term** collides with the 30-day nano-loan norm (MoKash, Numida). Options: make the Android app's loan products 61+ days with early repayment free (Branch and Carbon do this), or keep short tenors on web and USSD only. Confirm the current policy text.

### 3.9 Comparator: Kenya CBK Digital Credit Providers Regulations 2022
- Legal Notice 46 of 2022, licensing deadline September 2022 ([Kenya Law](https://new.kenyalaw.org/akn/ke/act/ln/2022/46/eng@2022-04-22) [P]; [The Star](https://www.the-star.co.ke/news/2022-09-08-digital-lenders-have-nine-days-to-get-new-licences) [S]).
- **Reg. 20:** bans threats and obscene language toward customers or their contacts. **Bans accessing the phonebook or contacting contacts** during collection. Bans publishing debtor information ([People Daily](https://peopledaily.digital/business/digital-lenders-dealt-a-blow-in-new-cbk-regulations) [S]).
- No negative CRB listing for amounts of KES 1,000 or less ([People Daily](https://peopledaily.digital/business/digital-lenders-dealt-a-blow-in-new-cbk-regulations) [S]).
- **Context:** Okash and Opesa contacted borrowers' phonebooks and were condemned by DLAK ([Citizen Digital](https://www.citizen.digital/business/digital-lenders-name-and-shame-rogue-peers-as-cbk-noose-draws-closer-335081) [S]). Unregulated lenders were barred from CRBs ([Business Daily](https://www.businessdailyafrica.com/bd/news/cbk-bars-digital-mobile-lenders-from-crb-listing-2286988) [S]). The ODPC fined Whitepath KES 5M and Mulla Pride KES 2.9M for contact abuse ([TechCabal](https://techcabal.com/2023/09/26/digital-lenders-fined-in-kenya/), [NTV](https://ntvkenya.co.ke/news/mobile-loans-firm-fined-for-accessing-borrowers-phone-books/) [S]). Some lenders went back to aggressive tactics by about 2025 ([Business Daily](https://www.businessdailyafrica.com/bd/economy/digital-lenders-risk-cbk-purge-on-rising-breaches-5002970) [S]).
- **Nigeria (FCCPC):** a ₦100M sanction regime, a ban on pre-authorised or automatic lending, and delisting of harassing apps ([Channels TV](https://www.channelstv.com/?p=955420), [Techeconomy](https://techeconomy.ng/again-fccpc-vows-to-crackdown-illegal-digital-loan-apps) [S]).

---

## 4. Cross-cutting UX patterns

### 4.1 Onboarding and KYC
- **Observed patterns:** phone number with OTP, then national ID (NIN, or BVN in Nigeria), then selfie/liveness, then a score. Fido does ID plus address plus a score assessment ([App Store](https://apps.apple.com/za/app/id6444769993) [P]). Numida adds proof of business and requires a MoMo number in the applicant's own name ([EWB](https://www.ewb.ca/ventures/numida-technologies) [S]).
- **NIN verification in Uganda:** NIRA database access through authorised APIs is used for KYC by "74+ institutions" (vendor claim) ([Youverify](https://youverify.co/blog/verify-uganda-national-id) [S]). Vendors offering Uganda NIN checks include Smile ID (match / partial / no match; the sync mode may fail if the ID authority is down) ([Smile ID docs](https://docs.usesmileid.com/products/id-verification) [P]) and Dojah ([Dojah docs](https://docs.dojah.io/api-reference/individual-verification/uganda/nin.md) [P]). ⚖️ Whether a selfie can be matched against NIRA biometrics, and the terms of NIRA access, need confirmation with NIRA and counsel.
- **Name match:** check that the MoMo account name (from the MTN/Airtel name lookup) matches the NIN name. This blocks "borrowing on someone else's number", which Fido explicitly warns about.
- **IPA Uganda finding:** phishing was the top challenge (33%) and 11% struggled with shortcode menus or the app ([IPA/UCC](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf) [P-research]). Onboarding should say clearly "Zenka will never ask for your PIN".

### 4.2 Low literacy, low bandwidth, feature phones, languages
- Only about 17% of Ugandans own a smartphone. An entry handset costs about 23% of average monthly income ([GSMA 2026](https://www.gsma.com/solutions-and-impact/connectivity-for-good/mobile-for-development/wp-content/uploads/2026/02/How-the-Mpola-Mpola-device-financing-scheme-supports-MTN-Ugandas-digital-inclusion-strategy.pdf) [P-research]). Note that the IPA phone sample of digital-finance users, which skews urban and educated, reported 81% smartphone access ([IPA/UCC](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf)). Zenka's early app users will be that urban segment. The mass market is on USSD.
- USSD is the main low-barrier channel. It needs no data or app, and data cost plus digital literacy are named as barriers ([GSMA USSD](https://www.gsma.com/mobilefordevelopment/wp-content/uploads/2018/05/Start-ups-using-USSD-to-tackle-SDGs.pdf) [P-research]). MoKash (`*165*5#`), Fuliza (`*334#`) and Fido's quick-pay code all offer USSD paths.
- **Languages:** English is the official language. Luganda is the most widely used indigenous language. Swahili is the second official language. Runyankole is common in the west. I found **no reliable census percentages** (the 2024 census language tables still need checking at UBOS) ([Knoema summary](https://hi.knoema.com/atlas/Uganda/topics/Census/datasets) [S, weak]). UMRA requires disclosures in the consumer's preferred **official** language, and oral explanation in a language they understand where needed ([UMRA CP 8(1)](https://umra.go.ug/wp-content/uploads/2023/04/FINANCIAL-CONSUMER-PROTECTION-GUIDELINES-FINAL-TWO.pdf) [P]). Parliament asked BoU in 2026 whether terms are explained in languages borrowers understand ([Monitor](https://www.monitor.co.ug/uganda/news/national/cosase-grills-bou-over-safeguards-for-digital-borrowers-5586998) [S]). **Recommendation:** launch with English and Luganda, and add Swahili and Runyankole-Rukiga later. A short audio or video explainer of the key facts in each language helps low-literacy users.
- **Data-light design (inferred from the above):** a small app bundle; text-first screens; optional images; cached offer data; SMS confirmations for every money event (also required by UMRA para 16.1 and Act s.87); and a web app that works on low-end Android browsers.

### 4.3 Repayment UX via mobile money
- **Observed patterns:** (a) an in-app "Pay" button that triggers a wallet prompt (Fido "Pay Back"); (b) a published **merchant code or pay-bill** for both networks: MTN MoMoPay `*165*3#` with a 6-digit merchant code ([MTN](https://www.mtn.co.ug/momo/pay-with-momo/) [P]) or Fido's MTN code `fido1` / Airtel Merchant ID; (c) a USSD quick-pay code; (d) third parties can pay on the borrower's behalf (Branch).
- **Auto-debit:** only wallet owners can sweep incoming funds (Fuliza: "Funds received in the account are then automatically used to repay", [Business Daily](https://www.businessdailyafrica.com/bd/markets/kenyans-borrow-sh629bn-from-fuliza-as-digital-overdraft-gains-5256022) [S]). M-Shwari can debit its own linked savings account ([NCBA KFD](https://ke.ncbagroup.com/wp-content/uploads/2019/11/M-Shwari-Key-Facts-21-June-23.pdf) [P]). **Flutterwave's documented Uganda flow is customer-authorised**: the customer authorises each charge with the provider ([Flutterwave Uganda docs](https://developer.flutterwave.com/docs/uganda) [P]). There is no documented pre-authorised recurring debit. Zenka should therefore design for **"we send you a payment prompt; you approve it with your PIN"** and must not promise auto-debit. Note also that Nigeria's FCCPC now bans pre-authorised or automatic lending ([Channels TV](https://www.channelstv.com/?p=955420) [S]).
- **Flutterwave mechanics:** `POST /v3/charges?type=mobile_money_uganda` with network `MTN|AIRTEL` and currency UGX. The response can include `meta.authorization` with a redirect. Completion arrives through a `charge.completed` webhook and **must be verified server-side before crediting** ([Flutterwave](https://developer.flutterwave.com/docs/uganda) [P]).
- **Partial payments:** accept any amount at any time. M-KOPA's daily micropayments and Kuda's 20% minimum show that small, frequent payments work ([GSMA](https://www.gsma.com/mobilefordevelopment/wp-content/uploads/2022/04/M-KOPA-Applying-the-pay-as-you-go-model-to-smartphones-in-Africa.pdf), [Kuda](https://www.kuda.com/blog/the-new-kuda-overdraft/) [P]).
- **Receipts:** issue a receipt immediately after every payment (Act s.87; UMRA DLG 16.1) [P].
- **Reminders:** plain SMS before the due date (Uganda RCT, +7–9% on-time) ([NBER](https://www.nber.org/papers/w17020)). The Zambia lender sends a reminder before the due date and monthly follow-ups after ([CEGA](https://cega.berkeley.edu/research/a-second-chance-at-financial-inclusion-the-impact-of-repayment-plans-and-incentives-on-delinquent-digital-credit-borrowers) [P-research]).

### 4.4 Loan cost disclosure
- **Best observed practice:** Carbon's store listing gives the rate, term, total repayable and APR in one sentence ([App Store](https://apps.apple.com/app/id1494856668) [P]). Tala shows the fee before acceptance and throughout the loan ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly) [P]). Branch states "no late or rollover fees" ([listing](https://index.interceptd.com/detail/app/com.branch_international.branch.branch_demo_android) [S]).
- **Worst observed practice:** fees presented as "not interest" (MoKash) ([Business Daily](https://www.businessdailyafrica.com/bd/corporate/companies/cba-eyes-uganda-mobile-users-with-m-shwari-replica-mokash-2123438) [S]); automatic 30-day rollovers at a new fee ([MTN FAQ](https://www.mtn.co.ug/?p=129534) [P]); "arbitrary" pricing ([Nairametrics](https://nairametrics.com/2022/08/03/review-fairmoney-offers-quick-loans-but-with-arbitrary-interest-rates/) [S]); representative examples that don't add up (Fido) ([App Store](https://apps.apple.com/za/app/id6444769993) [P]).
- **In Uganda, 54% of mobile-loan users learn the cost from an on-phone notice before the transaction** ([IPA/UCC](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf)). That pre-acceptance screen is the moment that matters.

### 4.5 Credit limit growth
- Common pattern: start small, raise the limit after on-time repayment, and sometimes lower the price too (Tala, Branch, Carbon, Fuliza) ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly), [Kenyans.co.ke](https://www.kenyans.co.ke/node/28769), [Carbon](https://apps.apple.com/app/id1494856668), [People Daily](https://peopledaily.digital/business/how-safaricom-sets-fuliza-limits/amp)).
- Visible score plus the actions that improve it: Fido Score ([FMO](https://future-minded.fmo.nl/future-of-finance-2025/loans-in-seconds) [S]).
- Usage data supplied by the user: Numida's sales log ([PromptLoop](https://www.promptloop.com/directory/what-does-numida-do) [S]).
- **Caution:** CGAP found that repeat borrowers who repay late face APRs above 700%, and that tiny first loans default at about 40% ([CGAP](https://cgap.org/node/3477)). Grow limits on *on-time* behaviour and on affordability, not simply on loan count. ⚖️ UMRA DLG 22(1) bans **increasing limits without customer consent**, so a limit increase must be an offer the user accepts, not an automatic change.

### 4.6 Collections and late-payment tone
- **Good practice:** Tala never contacts family or friends and applies zero tolerance to abusive agents ([Tala](https://tala.co.ke/2020/09/25/six-years-of-putting-customers-first-how-tala-lends-responsibly)). Flexible plans for hardship. Instalment plans for overdue loans, tested in an RCT ([IPA](https://poverty-action.org/helping-borrowers-recover-loan-default-evidence-digital-credit-sub-saharan-africa)).
- **Required in Uganda:** no contact-list messaging, no threats or obscenity, the named agent notified in advance, and approved agents listed at loan sanction (UMRA DLG 15.1) [P]. No pursuing non-guarantor third parties (UMRA CP 6(9)) [P]. Default interest must be simple and lower than the loan rate, capped at half the initial interest, with a total recovery cap (Act s.86; CP 8(4)(c); DLG 14) [P].

### 4.7 App review and complaint themes (synthesis)
| Theme | Evidence |
|---|---|
| Harassment and contact shaming | Uganda: [nymynet](https://nymynet.com/quick-loan-apps-in-uganda-hidden-dangers-data-risks-harassment/), [LexAfrica](https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/), [Eagle](https://eagle.co.ug/2024/12/19/tayebwa-demands-govt-action-on-harassment-by-online-money-lending-apps/); Kenya: [Citizen](https://www.citizen.digital/business/digital-lenders-name-and-shame-rogue-peers-as-cbk-noose-draws-closer-335081), [TechCabal](https://techcabal.com/2023/09/26/digital-lenders-fined-in-kenya/); Nigeria: [Nairametrics](https://nairametrics.com/2023/12/21/fccpc-reports-80-drop-in-loan-app-harassment/) |
| Hidden or unclear fees | [IPA/UCC 19%](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf); [CGAP Tanzania](https://cega.berkeley.edu/article/where-are-we-now-6-years-after-the-first-digital-consumer-credit-product-launched/); [Nairametrics on FairMoney](https://nairametrics.com/2022/08/03/review-fairmoney-offers-quick-loans-but-with-arbitrary-interest-rates/) |
| Data privacy and permission abuse | [TheCondia on FairMoney permissions](https://thecondia.com/fairmoney-loan-app-review/); [Business Daily ODPC probe of 40 lenders](https://www.businessdailyafrica.com/bd/economy/data-regulator-probes-40-digital-lenders-breaches-3974942) |
| Guarantors listed without their knowledge | [Monitor COSASE 2026](https://www.monitor.co.ug/uganda/news/national/cosase-grills-bou-over-safeguards-for-digital-borrowers-5586998); [Kenya Whitepath guarantor fine](https://techcabal.com/2023/09/26/digital-lenders-fined-in-kenya/) |
| Slow verification, crashes, unreachable support | [Fido reviews](https://apps.apple.com/za/app/id6444769993); [IPA/UCC: 31% poor care, 23% could not reach care](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf) |
| Exorbitant rates | [Pulse on illegal apps](https://www.pulse.ug/story/government-names-59-illegal-online-loan-apps-to-avoid-2024090308211359663); [Business Daily on Kenya APRs](https://www.businessdailyafrica.com/bd/news/cbk-bars-digital-mobile-lenders-from-crb-listing-2286988) |
| Positive themes: speed, ease | [IPA/UCC](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf); [brands.ng](https://brands.ng/fairmoney-review-2026-what-users-need-to-know/) |

Note: I could not scrape Google Play review text directly. These themes come from press coverage, the App Store and surveys.

---

## 5. Recommended Zenka borrower journey (web + Flutter)

Design principles, derived from the sections above: fast and easy (what users choose on); one number for the total repayable; no surprises; dignity in collections; minimum data; same flow on web, app and, later, USSD.

**Step 1: Landing and pre-qualification (no login).**
- Loan calculator: amount, then term, then **"You repay UGX X by DD MMM"**, with the interest rate per month and per year and all fees listed. "Regulated by UMRA, Licence No. …, [physical address]" in the footer and on every screen of the app (DLG 11(2), 19.1(d); CP 8(1)(h)).
- An official-looking anti-phishing notice: "Zenka will never ask for your MoMo PIN or a deposit".
- A language switch (English / Luganda) on the first screen.

**Step 2: Phone number and OTP.**
- The MoMo number must belong to the applicant. Check it with a network name lookup.
- Explicit consent screens: (a) privacy notice listing recipients and processors (DPPA notice); (b) credit-reference consent clause (DLG 10.2); (c) marketing opt-in, **unticked by default**.
- **No** contacts, SMS, call-log, gallery or fine-location permissions (DLG 9(3); Google Play).

**Step 3: KYC.**
- NIN plus name and date of birth, checked against NIRA through an authorised vendor.
- Photo of the ID front and a selfie with liveness check (⚖️ legal basis for the NIRA biometric comparison to be confirmed).
- Name match between NIN and the MoMo account.
- Show a progress bar ("Step 2 of 4"). Explain the reason for each request in one sentence.

**Step 4: Short application (target under 3 minutes and at most about 8 fields).**
- Income source, approximate monthly income, existing loans, purpose, and the next-of-kin or guarantor *only if the product requires it*. At most two guarantor numbers. Each guarantor confirms electronically and receives a written liability notice (DLG 20(3); CP 6(5)).
- An affordability check is mandatory (DLG 13.1; CP 6(1)(c)). Ask "How much could you comfortably repay per week?" and use the answer.

**Step 5: Offer with the Key Facts Statement, on one screen before "Accept" (DLG 12(4), 19.1; CP 6(2), 8(2), 8(4)).**
- Show, in this order:
  - **Total to repay: UGX X** (largest text, with the total cost of credit more prominent than the rate, per CP 8(6)(d))
  - Amount you receive: UGX Y, sent to MTN 07xx…
  - Due date(s) and instalments
  - Interest: z% per month = z×12% per year (Act s.85(2)(c) requires the yearly rate), flat or reducing balance
  - Each fee by name, and when it applies
  - **What happens if you pay late**: the exact simple-interest penalty in UGX per day or week, capped at ½ the initial interest; no compounding; no rollover fee
  - **Early repayment is allowed** and how much it saves (Act s.85(2)(h))
  - Cooling-off right, if eligible (CP 6(6))
  - Approved collection agents (DLG 15.1(g))
  - How to complain, and how to escalate to UMRA
- Provide: a "Read full terms" link; a downloadable PDF and an SMS summary; an audio explainer in Luganda and English.
- Require an **active confirmation** (for example, type or tap "I understand I will repay UGX X by DATE"), not a pre-ticked box.
- ⚖️ Use an e-signature and witness mechanism that satisfies Act s.85(1).

**Step 6: Accept and disburse.**
- Use a Flutterwave transfer to MoMo or Airtel Money. Show "Sending… / Sent" status and an SMS receipt with the reference (DLG 16.1).
- The loan becomes active **only after the transfer is confirmed**. Interest starts from the disbursement date.
- If the payout fails, auto-cancel the loan with no charge.

**Step 7: Repay.**
- **In app or web:** a "Pay now" button with an amount chooser (full / instalment / any amount). This triggers a Flutterwave mobile-money charge, which sends a PIN prompt to the phone. Track the status and verify the webhook server-side.
- **Offline:** show the Zenka MTN MoMoPay merchant code and the Airtel Merchant ID with exact USSD steps, so friends or family can pay too.
- Send an instant receipt by SMS and in the app after every payment (Act s.87).
- **Reminders:** at T-3 days, T-1 and the morning of the due date (by SMS, plus push for app users), then courteous follow-ups. No calls outside reasonable hours, and never to third parties.
- Let users pick or shift the due date within limits, following Tala's model.
- Offer a hardship and payment-plan request in self-service.

**Step 8: Limit growth.**
- On full on-time repayment, show "You've unlocked UGX N. Accept new limit?". Explicit consent is required (DLG 22(1)).
- Show a transparent "Zenka score / level" with the actions that improve it: on-time payments, early payments, a verified income source.
- Price step-downs for good history, within the cap. Any rate change needs UMRA approval first (DLG 22(2)).
- Add a **cool-down** before re-borrowing (for example, 24–72 hours) and a stop on more than N loans in 30 days, to address the "multiple loans a month" pattern.

**Step 9: Late and collections.**
- Day 1: friendly SMS. Day 3: in-app plan offer. Day 7: call from a named agent, introduced by SMS beforehand (DLG 15.1(f)).
- Penalty accrues as simple interest only, up to the caps, and is shown live in the app.
- Report to the credit reference mechanism only after notice (DLG 10).
- Scripts are reviewed by compliance. Calls are recorded. Use zero-tolerance agent rules.

---

## 6. Must-have product rules derived from regulation ⚖️

| # | Rule | Source |
|---|---|---|
| R1 | Show UMRA-regulated status, licensed company name and physical address in the app, on the web, in ads, SMS and contracts | DLG 11(2), 18.2, 19.1(d)(e); CP 8(1)(h) |
| R2 | Before acceptance, disclose fees, rate (and whether reducing balance), total cost of credit including fees, due dates and the complaints procedure, in a key facts summary | DLG 12(4), 19.1(a); CP 6(2), 8(2), 8(4)(g) |
| R3 | State interest as a percentage per year in the contract (and per month for clarity) | Act s.85(2)(c); CP 8(6)(c) |
| R4 | All-in price within 2.8% per month until counsel confirms whether fees are excluded; pricing engine enforces it as a hard cap | LN 21/2024; Act s.89–90 |
| R5 | No compound interest. No rate increase on default. Simple default interest only, lower than the loan rate and at most half the initial interest. Total recovery at most principal + interest equal to principal | Act s.86; CP 8(4)(c)(e); DLG 14 |
| R6 | No automatic rollover with a new fee (follows from R5 and s.89) | Act s.86, s.89 |
| R7 | Early repayment allowed. Disclose any early-termination cost | Act s.85(2)(h); CP 6(2)(b)(iii) |
| R8 | Receipt immediately after every disbursement and repayment | Act s.87; DLG 16.1 |
| R9 | No contacts, SMS or call-log access. No messaging third parties in collections. No threats, obscenity or shaming. Named agent notified in advance. Agent list given at sanction | DLG 9(3), 15.1; CP 6(9); Google Play |
| R10 | At most two guarantor contacts. Electronic confirmation with evidence. Written liability notice | DLG 20(3); CP 6(5) |
| R11 | Affordability assessment before every loan. No reckless lending or over-indebtedness | DLG 13.1; CP 6(1)(b)(x), (c), (d) |
| R12 | No change to terms, charges or limits without consent. 30 days' notice of changes. UMRA approval before changing the rate | DLG 22; CP 6(8) |
| R13 | Complaints: channel in the app, SMS acknowledgement, final response within 14 days (stricter than the 30-day DLG standard), escalation path to UMRA, logs kept, annual report | CP 9; DLG 17 |
| R14 | Credit-reference consent clause. Report accurately within 30 days | DLG 10 |
| R15 | PDPO registration. Consent and notice. Minimisation. Breach notification "immediately". Processor agreements with Flutterwave and KYC vendors. Cross-border assessment | DPPA s.19, 20, 23; Regs 13, 33 |
| R16 | Plain language, at least 10pt font, the consumer's preferred official language, oral explanation available | CP 6(1)(b)(vii), 8(1) |
| R17 | Ads that mention a rate must show the total cost of credit more prominently, and per month or per year. No misleading claims | CP 8(6); DLG 21; Act s.92 |
| R18 | No deposit taking or savings lock | DLG 3(2) |
| R19 | One app per product. No duplicate apps | DLG 18.3 |
| R20 | Cooling-off (3 working days, fee of at most 5%) for loans of UGX 3M+ and 1yr+ | CP 6(6) |
| R21 | Google Play: listing shows minimum and maximum term, maximum APR and representative example; terms over 60 days for loans offered in the Android app | Google Play policy |
| R22 | Written, signed and witnessed contract. ⚖️ Digital equivalent to be confirmed | Act s.85(1) |

Source keys: Act = [Tier 4 Act 2016](https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf); DLG = [UMRA Digital Lending Guidelines 2024](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf); CP = [UMRA Financial Consumer Protection Guidelines 2019](https://umra.go.ug/wp-content/uploads/2023/04/FINANCIAL-CONSUMER-PROTECTION-GUIDELINES-FINAL-TWO.pdf); LN 21/2024 = [ENSafrica summary](https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money); DPPA = [DLA Piper summary](https://www.dlapiperdataprotection.com/?c=UG&t=law); Google Play = [policy](https://support.google.com/googleplay/android-developer/answer/9876821).

---

## 7. Anti-patterns to avoid

1. **Contact-list harvesting or "social collateral"** (Okash/Opesa, Quickloan, Whitepath). Illegal under DLG 9(3) and 15.1, a criminal risk under the DPPA, and banned by Play. ([Citizen](https://www.citizen.digital/business/digital-lenders-name-and-shame-rogue-peers-as-cbk-noose-draws-closer-335081), [LexAfrica](https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/), [TechCabal](https://techcabal.com/2023/09/26/digital-lenders-fined-in-kenya/))
2. **Reading SMS inboxes for scoring** (as in the Tala and FairMoney model) ([unitQ](https://www.unitQ.com/unitq-scorecards/tala/), [TheCondia](https://thecondia.com/fairmoney-loan-app-review/)). Banned for e-KYC and delinquency management by DLG 9(3).
3. **Calling it a "fee, not interest"** to obscure cost, or to get around the cap (MoKash framing) ([Business Daily](https://www.businessdailyafrica.com/bd/corporate/companies/cba-eyes-uganda-mobile-users-with-m-shwari-replica-mokash-2123438)).
4. **Automatic rollover at a new fee** ([MTN FAQ](https://www.mtn.co.ug/?p=129534)). It is the main driver of CGAP's 700%+ APR cases ([CGAP](https://cgap.org/node/3477)).
5. **Upfront fee deducted from disbursement without showing net received.** Always show "you receive" and "you repay" side by side (Fido's commitment fee deducted from principal: [App Store](https://apps.apple.com/za/app/id6444769993)).
6. **Representative examples that don't add up** (Fido). Generate them from the pricing engine and unit-test them.
7. **Pre-approved or auto-disbursed loans without an explicit request.** Banned in Nigeria ([Channels TV](https://www.channelstv.com/?p=955420)), and in Uganda they conflict with DLG 22(1) consent.
8. **Silent limit increases** ([DLG 22(1)](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf)).
9. **Guarantor without consent** ([Monitor COSASE](https://www.monitor.co.ug/uganda/news/national/cosase-grills-bou-over-safeguards-for-digital-borrowers-5586998)).
10. **Threatening copy** ("legal action TODAY"). The Okash sample message is an example ([Citizen](https://www.citizen.digital/business/digital-lenders-name-and-shame-rogue-peers-as-cbk-noose-draws-closer-335081)).
11. **Asking for deposits or "processing fees" before a loan.** This is a scam signal Fido warns against ([App Store](https://apps.apple.com/za/app/id6444769993)).
12. **Unreachable support.** 23% of Ugandan digital-finance users could not reach customer care ([IPA/UCC](https://poverty-action.org/sites/default/files/Uganda-Consumer-Survey-Report.pdf)).
13. **Multiple clone apps or brands** (DLG 18.3), and an app name that differs from the licensed company name without registration (DLG 12(1)).
14. **Tiny first loans with high default** pushing people onto bad credit records. CGAP recommends a minimum threshold for bureau reporting, and Kenya bans negative listing at KES 1,000 or less ([CGAP](https://cgap.org/node/3477), [People Daily](https://peopledaily.digital/business/digital-lenders-dealt-a-blow-in-new-cbk-regulations)).

---

## 8. What the borrower dashboard (web) and mobile app home must show

**Top card: the active loan (or "Borrow" if none)**
- **Amount left to pay (UGX)**, as the largest number.
- **Next payment: UGX X due on DD MMM** (with a "in N days" countdown), and a primary **Pay now** button.
- Progress bar: paid vs total repayable.
- Breakdown on tap: principal, interest to date, fees, any late charge (with the cap shown), and **early payoff amount today**.
- Status chip: On track / Due soon / Overdue N days. Neutral colours, no alarming red walls.

**Secondary blocks**
- **Pay offline:** MTN merchant code, Airtel Merchant ID, USSD steps, a "share with someone who will pay for you" option.
- **Repayment schedule:** each instalment with paid or unpaid status. Option to change the due date or request a plan.
- **Receipts and history:** every disbursement and payment, with Flutterwave or network reference; downloadable statement (CP 6(7)).
- **Documents:** Key Facts Statement, signed agreement, and the approved collection-agent list (DLG 15.1(g)).
- **Limit and level:** current limit, next unlock criteria ("Repay on time 2 more times"), and an accept-limit-increase prompt.
- **Help and complaints:** in-app ticket, call/WhatsApp, SMS acknowledgement, "Escalate to UMRA: 0800 111 449 / complaints@umra.go.ug" ([UMRA toll-free in DLG back page](https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf), [Pulse](https://www.pulse.ug/story/government-names-59-illegal-online-loan-apps-to-avoid-2024090308211359663)).
- **Trust footer (always visible):** "Regulated by UMRA, Licence No. …", physical address, "We never contact your friends or family", "We never ask for your PIN".
- **Language toggle** and a link to the **Learn** section (short Luganda/English explainers, as in Tala's Learn Center).

**Mobile-specific (Flutter)**
- Under 1 MB of data per session. Cache loan status offline with a "last updated" time. Show an SMS fallback for receipts.
- Push notifications only for money events and reminders, with opt-out for marketing.
- Requested permissions: camera (KYC only, at the moment of use), notifications. **No contacts, SMS, storage, location, or installed-apps access.**

---

## 9. Open questions for counsel and the next research round

1. Which licence route: UMRA money lender (cap applies), Tier 4 MFI (cap reportedly doesn't apply), or bank partnership? Is UMRA licensing digital lenders today (after the January 2024 suspension)?
2. Is the 2.8% per month cap interest-only, or all-in including fees? Obtain the gazetted text of Legal Notice No. 21 of 2024.
3. How to satisfy s.85 "signed … witnessed by a third party" for app contracts?
4. Which applies when the 2024 DLG and the 2019 CP guidelines conflict (for example, complaints within 30 days vs 2 weeks)?
5. NIRA API access terms and the legal basis for selfie-to-NIRA biometric matching.
6. UMRA credit reference mechanism: is it operational, and in what format?
7. Google Play: is Uganda now on the personal-loan declaration list, and does the 60-day minimum constrain Zenka's 30-day products?
8. Flutterwave: is any pre-authorised or recurring mobile-money debit available in Uganda? (None is documented.)
9. 2024 census language data (UBOS) to set language priorities.
10. Direct scrape of Google Play reviews for Ugandan lenders (not done here; themes come from secondary sources).
