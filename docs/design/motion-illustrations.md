# Animated illustrations (LendWise app)

Status: designed in Figma (`LendWise App` page, file `rzySjYICQ21AZn7vo41Rnh`), 2026-11-18.
Not yet built in Flutter.

## What we learned from the references

- **digiPay UI kit:** pictures appear at only two kinds of moment: onboarding heroes (card, coin stack,
  umbrella) and success screens (check badge, the new card). Lists and forms use plain icons.
- **LuxPay:** no pictures at all. One outlined 24 px icon set, round filled action buttons.
- **Fintech motion practice:** play a success animation once, after the server confirms, and keep it
  short (roughly 0.7 to 1.2 s). Do not animate things people see many times a day. Empty states must
  keep their text, because screen readers do not read the animation.

So LendWise uses pictures only on success, "sent for checking" and empty screens. Everywhere else
stays icon-only. The pictures use the palette of the loan-purpose pictures on B2: green `#1FA84A`,
dark green `#11602F`, mint `#BFE6CC`, soft mint `#EAF7EE`, navy `#1A2E44`, yellow `#F5B638`.

## Motion rules

1. One thing at a time: background shape, then the object, then its details, then the tick, then text,
   then the button.
2. Entrances: fade in while rising 12 to 24 px, ease-out, 0.4 s.
3. Pops (badges, ticks, shields): scale from 0.2 to 0.4 up to 1 with a light spring (bounce 0.35).
4. Ticks and text lines draw on with a path trim, 0.2 to 0.3 s each, about 0.1 s apart.
5. Each screen settles within 1.5 s. Nothing loops, except the slow scan ring on "ID sent", which
   says "still checking".
6. Respect the system "reduce motion" setting: show the final frame with no animation.

## Screens

| Screen | Picture | Sequence (seconds) |
| --- | --- | --- |
| B5 Request received | Form with a green tick badge and a coin | mint circle 0.05, form rises 0.2, lines draw 0.5 / 0.62 / 0.74, badge pops 0.9, tick draws 1.05, coin 1.2, title 1.0, text 1.12, button 1.3 |
| K8 ID sent for checking | ID card with a shield, dashed scan ring | circle 0.05, ring fades in 0.2 and turns slowly (-75 deg over 2.4 s), card rises 0.25, photo 0.5, lines 0.6 / 0.7 / 0.8, shield pops 0.95, tick 1.1, text from 1.1 |
| N3 Notifications, empty | Bell with a yellow dot | circle 0.05, bell drops in 0.15, swings from its top 0.45 to 1.45 (12, -9, 5, -2, 0 deg), clapper lags behind it, dot pops 1.2, text from 0.5 |
| L0 My loans, none yet | Wallet with a note rising out | circle 0.05, wallet rises 0.2, note rises out with a spring 0.55, clasp pops 0.75, text from 0.8 |
| RB5 Payment received (sheet) | Green tick with six small sparks | circle pops 0.05, tick draws 0.3, sparks move outward 0.43 to 0.9, title 0.55, amount 0.67, level chip 0.79, Done 0.91 |

## Building it in Flutter

Each picture can be exported from Figma as SVG and animated in code (`flutter_svg` plus
`AnimationController` with `Interval` curves), or rebuilt as a Lottie file once LottieFiles is
connected. The timings above are the source of truth either way.
