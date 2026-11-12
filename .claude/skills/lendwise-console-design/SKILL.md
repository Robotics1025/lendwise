---
name: lendwise-console-design
description: Design rules for the LendWise staff console (apps/admin-web) - tables, list pages, the members/customers list, the help-desk chat, dashboard cards. Use before building or restyling any console page so every screen looks like one professional product. Studied from Preline Pro template previews; describes the patterns in our own words and must not be used to copy Preline code.
---

# LendWise console design

Reference screenshots: `docs/design/references/preline/` (Preline Pro previews; paid licence, so
take direction only, never their markup) and `docs/design/references/*.png`. Build everything
from our shadcn components in `apps/admin-web/src/components/ui` and blocks in
`src/components/app`. Keep the LendWise palette: navy `#07213C`/`#1A2E44`, mint `#22D172`, deep
green `--brand-deep`; light canvas, white surfaces; light and dark themes.

## Overall feel

- Calm, dense, readable. White cards on a very light grey canvas, 1px hairline borders
  (`border-border`), radius 12-16px, almost no shadow (a hairline beats a shadow).
- One accent colour for primary actions and links; status colours only for status.
- Type: page/card titles 18-20px semibold; body 14px; secondary text 13px muted; numbers large
  and bold where they are the point of the card.
- Generous but consistent spacing: card padding 20-24px, row height 56-64px, gaps of 16/24px.

## Tables and list pages (the most important pattern)

A list page is ONE white card that contains everything:
1. **Card header row**: title with the count in muted text, e.g. `Customers (1,810)`; primary
   action button on the right (`+ New ...`) when there is one.
2. **Toolbar row**: a wide search input with a leading search icon and a light grey fill on
   the left; on the right, compact dropdown filters that read as plain text with a chevron
   ("All status v", "All events v") or an outlined "Filter" button with a count badge;
   optional "Import / Export" outlined button.
3. **Column headers**: small (12px), uppercase or sentence case, muted grey, with a sort icon
   on sortable columns; a light top and bottom hairline; no coloured header bar.
4. **Rows**:
   - first column = identity: avatar (photo or coloured initials circle 36-40px) + name
     (14-15px semibold) + one muted subline (email, phone, reference, "Member since 11 Mar");
   - status column = a small coloured dot + label, with an optional muted sub-label beneath
     ("Paid member" / "Gold tier"); or a soft pill badge;
   - amounts right-aligned, tabular figures; dates muted;
   - tags as small grey rounded chips; progress as a thin bar with "3/5";
   - trailing "Details >" text link (accent colour) instead of a heavy button;
   - row hover = very light grey; selected = checkbox column on the left;
   - thin dividers between rows, no zebra stripes, no vertical lines except subtle column
     separators when a table is wide.
5. **Footer**: "Showing 1-10 of 1,810" muted on the left, pager (prev / page numbers / next)
   on the right.
6. **Optional right panel** (members page): a narrow column of summary cards beside the
   table - e.g. "Membership status, last 7 days, down 12.9%", two big numbers with a split bar,
   a list of tiers as horizontal bars with counts.

LendWise mapping: Customers = members page (name, phone, ID status with dot, loans count,
joined date, Details >; right panel: verified vs pending split, borrowers by level).
Requests, Loans, Payments, Late payers, Audit log all use the same card + toolbar + rows.

## Dashboard cards (Home, Reports)

- A grid of cards, each with a small header (title left; a status pill, date-range selector,
  download or kebab icon right).
- **Big number card**: a very large number (40-48px) in the accent or ink colour, one muted
  explanatory sentence, and a row of three small grey tiles each with an icon, a label and a
  bold value.
- **Breakdown card**: a single segmented bar across the top (one colour per part), then a
  list of rows with a coloured square, a label and a value on the right; an avatar stack
  with "+215k more" at the bottom; a footer link "View full reports" centred above a hairline.
- **Total card**: currency symbol small and raised next to a big total; a legend list with
  value and a coloured up/down trend arrow + percentage; a small line chart below.
- **Wide chart card**: title with a dropdown, big value with a trend arrow, a muted
  comparison sentence in red/green, a legend top-right and a soft area chart.
- Toggle rows ("Push notifications - Automatically send...") with a switch on the right.

## Help desk (Chats)

Three panes on desktop, stacked on phones:
1. **Inbox column** (~300px): header "Inbox" with a sort dropdown ("Newest") and a compose
   icon; a search input; text tabs (All / Open / Answered / Closed) with an underline on the
   active tab; conversation rows = avatar (with a green online dot when relevant) + name +
   last message preview (bold when unread) + relative time ("1M", "14M", "2H") top-right +
   blue/mint unread count badge or double-tick read mark.
2. **Thread pane**: header with avatar, name, status ("Online" in accent), and icon actions on
   the right (mute, tag, more, toggle details). Day separator centred ("Today"). Customer
   messages on the left in white bubbles with the sender's first name above and time below;
   staff replies on the right in a tinted (accent at ~10%) bubble with time and read ticks;
   quoted replies show a coloured left bar. Composer docked at the bottom: borderless
   "Message Costa" input, attach and emoji icons left, send button (round, accent) right.
3. **Details pane** (~300px, closable): large avatar, name, status; two outlined buttons
   ("View profile", "Send email"); collapsible sections "User details" (icon + label + value
   rows: phone, NIN ending, district, loans) and "Shared media".
- A narrow icon rail on the far left is optional; the console sidebar already plays that role.

## Feedback

- Toasts: top-centre, icon in a tinted circle, coloured edge, bold title + one line.
- Big moments: `celebrate()` success overlay (components/app/SuccessOverlay.tsx).

## Do / don't

- Do keep every page in one card with header, toolbar, rows and footer.
- Do show people as avatar + name + subline everywhere they appear.
- Don't use coloured table header bars, zebra stripes, heavy shadows, or big filled buttons
  inside rows.
- Don't invent data to fill a design; when the API lacks a figure, leave the tile out.
