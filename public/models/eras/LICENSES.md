# Era models: sources and licences

Every model here is original work for this site. Each was built from its own FreeCAD script in `scripts/models/freecad/`, and none contains a downloaded asset, a texture or a third-party mesh. `npm run models` rebuilds them all. `manifest.json` gives the same facts in machine-readable form, with triangle counts and sizes.

| File | Era | Parts (glTF nodes) | Source | Author | Licence | Date |
|---|---|---|---|---|---|---|
| `undrd.glb`, `undrd.lo.glb` | Undrd | endmill, collet, holder, spindle, head, coolant, vise, stock | `scripts/models/freecad/era_undrd.py` | Pixelkiller | Own work | 2026-12-13 |
| `ledger.glb`, `ledger.lo.glb` | Ledger | case, screen, button, side keys, port | `scripts/models/freecad/era_ledger.py` | Pixelkiller | Own work | 2026-12-13 |
| `square-enix.glb`, `square-enix.lo.glb` | Square Enix | climber, bearer, archer, pillar nw/sw/ne/se, torch nw/sw/ne/se, relic | `scripts/models/freecad/era_square_enix.py` | Pixelkiller | Own work | 2026-12-13 |
| `gamesys.glb`, `gamesys.lo.glb` | Gamesys | bezel, bulbs, housing, lever | `scripts/models/freecad/era_gamesys.py` | Pixelkiller | Own work | 2026-12-13 |
| `nutri-ventures.glb`, `nutri-ventures.lo.glb` | Nutri-Ventures | critter-curl, critter-twin, critter-leaf, critter-bud, critter-tuft | `scripts/models/freecad/era_nutri_ventures.py` | Pixelkiller | Own work | 2026-12-13 |
| `mobbit.glb`, `mobbit.lo.glb` | Mobbit | board frame, kiosk, seats, desk | `scripts/models/freecad/era_mobbit.py` | Pixelkiller | Own work | 2026-12-13 |
| `leo-burnett.glb`, `leo-burnett.lo.glb` | Leo Burnett | turntable, trainer, car, wheel fl/fr/rl/rr | `scripts/models/freecad/era_leo_burnett.py` | Pixelkiller | Own work | 2026-12-13 |
| `pkage.glb`, `pkage.lo.glb` | Pkage | artist 01 to artist 14, player, progress | `scripts/models/freecad/era_pkage.py` | Pixelkiller | Own work | 2026-12-13 |
| `novabase.glb`, `novabase.lo.glb` | Novabase | frame, monitor, screen, progress, back, next, chart, coins | `scripts/models/freecad/era_novabase.py` | Pixelkiller | Own work | 2026-12-13 |

## Why nothing was downloaded

The brief allowed CC0 models from Kenney, Quaternius, Poly Pizza, Poly Haven or the Khronos samples. Kenney's site refused automated downloads from the build machine (HTTP 403), and the other libraries were not tried. Instead, every model was drawn from a script in the era palettes. That gives one coherent look across the eras, with poses and proportions made for the scenes (a typical CC0 character ships skinned in a T-pose, and many kits use a textured atlas). It also keeps the originality rules easy to check. If a downloaded CC0 model is added later, record its source URL, author, licence and download date here and in `manifest.json`, and keep the download in its own folder outside the repository.

## Originality checks

- **Trainer.** A generic sneaker: two-layer sole, lofted upper, toe cap, heel counter, lace panel, tongue and pull tab. No swoosh, stripes or brand marks.
- **Car.** A generic small hatchback with a plain intake. No recognisable silhouette, grille or badge.
- **Heroes.** Generic fantasy archetypes:
  - a climber with a rope and a short pick;
  - a shield bearer with a plain round shield and a short sword;
  - an archer with a hood, a bow and a quiver.

  None has a cape, emblem, star shield, hammer, armour suit or twin pistols.
- **Hardware wallet.** A rounded slab with a square screen, one round button, two side keys and a cable port. No swivel cover, no stick shape and no real device's proportions.
- **Creatures.** Five original round critters, built from the site's own style recipe (`src/components/eras/props/critters.ts`).
- **Artist pyramid.** Fourteen plain cubes. Each front has a blank name plate (no lettering), and each back has an abstract poster portrait built from discs, bars and halftone squares. None shows a real artist, photograph, name, club logo or wordmark.
- **Music player.** A generic portable player with a handle, one round grille, a level display, a progress strip, a play button and two small buttons. No maker's shape or badge.
- **Course player.** A generic silver flat-panel monitor showing an invented course screen: a menu, a three-answer quiz, a progress strip, and Back and Next buttons. It has no bank's name or mark. The bar chart and the plain coins carry no currency or national symbol.
- **Machine shop.** A generic spindle, holder, collet nut and four-flute end mill, a generic vise and a plain stock block. No machine maker's shapes or badges.
