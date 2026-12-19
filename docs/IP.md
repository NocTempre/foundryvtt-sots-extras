# IP bar

Owner ruling, 2026-12-17: the same strict policy as acks-extras. No book IP
ships; the repo ships code and the instructions for loading the content from
the user's own copy. **No rules words ship, no page values ship, and a
reference to the page does.**

| What | Ships | Notes |
| --- | --- | --- |
| Code: procedures, which modifiers exist, when they apply, how they combine | Yes | The rule performed, never its wording |
| Extraction specs: page, box and order of what to read, book fingerprints | Yes | Instructions, not content |
| Page references ("LF p. 12") in lang, templates, comments, docs | Yes | A pointer that only pays out to a reader who owns the book |
| Book titles and page references shown in the UI before import | Only where needed | To say where content will go once imported, as in the importer; not scattered across sheets (owner, 2026-12-17) |
| GUMSHOE SRD terms and values (tests, spends, pools, refresh, Difficulty 4) | Yes, cited to the SRD | OGL and CC BY 3.0 |
| Neutral keys for every book item: ability1, talent3, faction7, npc5, foe2, scene4 | Yes | Even where the printed name is a common word; every real name arrives at import (owner, 2026-12-17) |
| Names printed on the blank character sheet (its field labels, ability groups, ability and Talent names, Health, Morale, Threshold, Armor, Grit) | Yes, as the system values, with no import needed | Owner's exception, 2026-12-17; the sheet's blank lines (Allegiances, Gear, Spheres) carry no names, so what goes on them stays neutral |
| Generic nouns for mechanics past the blank sheet: Favor, Grudge, Advancement points, Iconic gear, Repute | Yes, as lang labels, with no import needed | Owner's ruling, 2026-12-18: generic nouns, fine to ship in code. Labels for fields and mechanics only, never book items (the neutral-keys row still holds). Only these five; any other term (Drives, band names, Difficulty level names) still goes to the owner |
| The game's name, in the title, the README and the licence's notice | Yes | Says what the module works with; nothing of the books ships, so no licence is claimed (owner, 2026-12-18) |
| Fonts (Uncial Antiqua, EB Garamond) with their OFL text | Yes | SIL OFL 1.1, via @fontsource |
| Any other printed name: factions, people, places, foes, scenes | Never | Except the five nouns above; Neutral label plus a locator (a key number or a hash of the folded letters); the words arrive at import |
| Any value read off a page (default Thresholds, Grit, band edges, costs) | Never | Imported, editable by hand, blank with its page reference until then |
| Rules prose, paraphrase, descriptions, stat blocks, option tables | Never | Imported from the user's copy |
| Book art, textures, images, sheet artwork | Never | A spec row names page and box; the importer renders it into the user's world |
| Styling that matches the books by colour, font or shape (palette, Garamond and uncial faces, banner shapes, borders) | Yes | Module styling, owner's ruling 2026-12-17 |
| Generated art | Never | Book art via import, or openly licensed art referenced with attribution |
| Header styles built from text and boxes (bracketed or notched banner ends) | Yes | A match, not art (owner, 2026-12-17) |
| Book colours, including a chapter's colour used for what that chapter covers | Yes | Colour is not IP; the key naming each colour's chapter arrives by import, and colour styling may move to import later on request (owner, 2026-12-17) |
| Plot-map scene layouts and their tools | Yes | The book's background textures come as import options (owner, 2026-12-17) |
| Ribbon titles, scrollwork and other drawn ornament | Never redrawn | No recreated or generated images; imported art may be collaged into new uses (owner, 2026-12-17) |

Rules:

- Every imported field can also be filled by hand, so play never depends on
  the importer alone.
- A borderline name or value goes to the owner before it ships. Terms the
  GUMSHOE SRD itself uses (Health, Armor, General, Investigative) are open and
  may be named.
- Which neutral label stands for which name is kept local-only, never in the
  repo.
- The release zip is scanned for the books' names before it ships.
- What the importer writes stays in the user's world. Do not share or upload
  it.

## Shipped today and not yet compliant

None known. The phase 0 cleanup (2026-12-17) took the city name out of the
theme, README and changelog, the faction and other book names out of the
README, the printed Threshold and Grit defaults out of the preset (they start
at 0), "Drives" and "Iconic Gear" out for the sheet's own labels, and the
theme's stone texture out for a flat page colour. "Iconic gear" returns as the label of a
mark on a Gear line under the 2026-12-18 ruling; the Gear box keeps the sheet's own label.
