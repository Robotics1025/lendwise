# Image credits and licences

## Public website design (apps/website)

The website reproduces the Figma Community file **"LOAN-WEBSITE (Community)"**, template name
"TrendWise" (the cover page calls it "QuickFunds"), file key `dQzcBz3EeNPk17xc2oDck4`, rebranded as
LendWise. Every illustration and icon under `apps/website/public/images/figma/` and
`apps/website/public/figma/bottom/` was exported from that file with the Figma MCP tools on
2026-10-31.

- **Author:** not shown in the file. Neither the layers nor the cover page carry an author name,
  licence note or credits, and the MCP tools do not expose the Community publisher. Look it up on
  the file's Community page before launch.
- **Licence:** Figma publishes Community files under CC BY 4.0 unless the publisher states
  otherwise, so attribution to the publisher is required. This is unverified, because the publisher
  could not be read.
- **Illustrations:** the bank, application, document drawer, wallet, approval and "About us"
  drawings look like Storyset (Freepik) artwork: same line style and palette, and a misspelled
  "APPLIACTION" on the phone. Storyset's free licence requires the credit "Illustrations by
  Storyset" with a link to https://storyset.com. A paid Freepik licence removes that requirement.
  This is unverified. The client must either confirm the source or add the credit before launch.
- **Removed asset:** the design's footer background (`footer-bg.jpg`) is an iStock image. Its XMP
  metadata says "Getty Images/iStockphoto", asset 1136322848, creator "Juksy", and it is the 612 px
  comp size. It is not licensed for use, so it is not shipped; the footer uses a CSS backdrop instead.
- **Edits:** SVGs were exported as single files per illustration, optimised with svgo, and had the
  export's page-background rectangles removed. The globe's 6,116 dot paths were re-encoded as one
  path of ellipse arcs: 1.4 MB down to 25 KB gzipped, with the same positions and sizes. The
  application PNG was converted to AVIF/WebP.

| File(s) | Figma node |
|---|---|
| `images/figma/hero-bank.svg`, `hero-bank-dark.svg` | 26:14, 236:6158 |
| `images/figma/hero-globe.svg` | 221:12279 |
| `images/figma/service-personal.svg`, `service-business.svg` | 13:66, 14:81 |
| `images/figma/step-application.{avif,webp}` | 33:1173 |
| `images/figma/step-documents.svg`, `-dark.svg` | 34:1436, 236:7207 |
| `images/figma/step-assessment.svg`, `-dark.svg` | 35:1633, 236:7325 |
| `images/figma/step-approval.svg`, `-dark.svg`, `step-approval-subtract.svg` | 49:338, 236:7409, 30:1143 |
| `images/figma/icon-moon.svg`, `icon-sun.svg`, `nav-underline.svg` | 239:12294, 239:12296, 25:48 |
| `figma/bottom/*` (about illustration, footer icons and underlines) | 97:500, 96:216–96:231, 96:214, 96:240 |

The LendWise leaf logo mark is the project's own and is not from the design.

## Mobile money network logos (borrower portal)

Shown only to identify the borrower's own mobile money network on their dashboard and profile.
These are trademarks of their owners; check the networks' brand guidelines before launch.

- `apps/borrower-web/public/brands/airtel.svg`: Airtel Africa logo, from Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Airtel_Africa_logo.svg
- `apps/borrower-web/public/brands/mtn.svg`: MTN 2022 logo, from Wikimedia Commons, https://commons.wikimedia.org/wiki/File:MTN_2022_logo.svg (shown on MTN yellow #FFCB05)
