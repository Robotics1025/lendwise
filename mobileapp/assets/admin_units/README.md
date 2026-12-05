# Uganda administrative units (bundled)

`uganda_admin_units.json.gz` (about 37 KB gzipped, 107 KB raw) holds the
district → county / division → sub county / town council → parish / ward tree
that the ID-verification "Home address" step uses for its pickers and for
"Use my current location". Format:

```json
{"v":1,"t":[["KAMPALA",[["NAKAWA DIVISION",[["NAKAWA",["BANDA", "..."]]]]]]]}
```

Villages are **not** bundled. We found no village list with a licence that
clearly allows use in a commercial app (see "Rejected sources"). Village stays a
free-text field.

## Sources

| Levels | Dataset | Publisher | Licence | Retrieved |
| --- | --- | --- | --- | --- |
| District, county, sub county | Uganda - Subnational Administrative Boundaries (COD-AB), v01, `uga_admin_boundaries.xlsx` — <https://data.humdata.org/dataset/cod-ab-uga> | Uganda Bureau of Statistics (UBOS) with WHO; published by OCHA on HDX (valid on 24 Aug 2020, reviewed 21 Sep 2026) | CC BY-IGO 3.0 (commercial use allowed with attribution) | 2026-11-14 |
| Parish | Uganda Administrative Boundaries as of 17-08-2018, `PARISHES_2016_UTM_36N.dbf` — <https://data.humdata.org/dataset/uganda-administrative-boundaries-as-of-17-08-2018> | Uganda Bureau of Statistics | Public Domain / CC0 | 2026-11-14 |

Attribution (CC BY-IGO): "Administrative units: Uganda Bureau of Statistics,
via OCHA Common Operational Datasets (HDX), CC BY-IGO." Add this line to the
app's open-source / data notices screen when one exists.

SHA-256 of the downloaded UBOS 2018 zip:
`f64e8df3d3aa40c21caed4dc884703c9e72c6504f2768f322b985397482327c0`.

## How it was built

`mobileapp/tool/admin_units/build.py` (Python standard library only):

```bash
python3 -I tool/admin_units/build.py tool/admin_units <inputs dir> \
  assets/admin_units/uganda_admin_units.json.gz lib/data/uganda_districts.dart
```

`<inputs dir>` holds `codab.xlsx` and `dbf/PARISHES_2016_UTM_36N.dbf`.

- Names are upper case to match the app's district list. `SSEMBABULE` is kept as
  the app's `SEMBABULE`.
- Kampala: COD-AB has one county (KCCA) whose units are the five divisions.
  People write the division as the county, so each division is the county
  (`NAKAWA DIVISION`) with one sub county of the same name (`NAKAWA`).
- Parishes (2016) are attached to the 2020 sub counties by name (exact, then
  without "Town Council" / "Division" style endings), narrowed by county and
  district when a name repeats. 7,147 of 7,572 parishes matched; 198 of 1,520
  sub counties have no parish list (mostly created after 2016). In those cases,
  and for any missing place, the picker offers "My … is not listed" and the
  person types it.
- `TEREGO` (in the app's list, created after 2020) has no tree; every level is
  typed there. `KALAKI` was added to the app's district list from COD-AB.

## Rejected sources

- `gxnsamuel/UG-AU-DS-2022` (Electoral Commission 2022 extract with villages):
  GPL-3.0, not suitable for bundling in a closed-source app.
- `paulgrammer/ug-locale` (villages): no LICENSE file (README says MIT,
  package.json says ISC) and data scraped from the passport portal.
- `ug-locations` (npm, MIT code): data derived from the GPL extract above.

Refresh when UBOS / OCHA publish a newer COD-AB, or if an openly licensed
village list appears.
