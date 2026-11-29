# SVG map contract

The interactive map of Montenegro comes from the designers' Figma file, page **4 · Map handoff (developers)**. This is the contract between that export and the app. The places on the map are the ones in the [content manifest](content-manifest.md), with the same ids.

## The export

- Export the frame **EXPORT → montenegro-map.svg** as SVG with **Include id attribute** and **Outline text** on. Every changeable layer is switched on in that frame, because hidden layers are not exported.
- The viewBox is `0 0 1600 1000`, with nothing outside it. Delete the fixed `width` and `height` that Figma writes.
- The export is vector only: no images, scripts or text elements, and no masks or clip paths.
- Every id is lowercase-hyphen and unique. Layers have no transforms, so every coordinate is absolute in the viewBox.
- The app does not use the export directly. `apps/web/scripts/build_map.py` splits it (see [frontend architecture §8.2](../frontend-architecture.md)):

  ```bash
  cd apps/web
  uv run --no-project --with shapely python scripts/build_map.py path/to/montenegro-map.svg
  ```

## Ids

There are three regions, and their places, all with content-manifest ids:

| Region           | Places                                                                              |
| ---------------- | ----------------------------------------------------------------------------------- |
| `region-coast`   | `location-budva`, `-tivat`, `-kotor`, `-herceg-novi`, `-bar`, `-ulcinj`             |
| `region-central` | `location-cetinje`, `-podgorica`, `-danilovgrad`, `-niksic`, `-skadar-lake`         |
| `region-north`   | `location-kolasin`, `-durmitor`, `-pljevlja`, `-bijelo-polje`, `-berane`, `-rozaje` |

- **Inside every `location-<id>`:**
  - `location-<id>-visual`, holding `illustration-<id>`, `label-<id>` and `leader-line-<id>`
  - `marker-<id>` (the state badge)
  - `decoration-<id>-completed` (a flag)
  - `hit-area-<id>`
- **Every region group** also contains:
  - `region-<id>-shape`
  - `scenery-<id>`
  - `decorations-<id>`
  - `overlay-fog-<id>`, holding `fog-veil-<id>` and `cloud-<id>-n`
  - `status-region-<id>`
- **Top level:** `background` (with `country-outline` and `neighbours`), `map-title`, `compass`, `rewards` and `guide-eagle`.

## States

These follow the server's states (ADR 0005), plus the ones only the screen uses. A state is never shown by colour alone.

- **A place** can be:

  - `locked`: a lock
  - `available`: its number in its region
  - `active`
  - `in-progress`: an arc
  - `completed`: a green disc with a tick
  - `loading`: a dashed ring and dots
  - `error`: a soft coral disc with a retry arrow

  The one next place to go has a ring.

- **A region** is locked (fog over it, its places hidden), available, in progress (its count of done places), or completed.

## What the app does differently from the export

The script keeps the art and redraws what changes with state or language. The app draws these itself, so the export's versions are left out:

- Markers, name pills, region chips and completed flags.
- **The guide eagle, Earl.** He moves, so he is drawn from the Figma component ("Guide eagle", 120 × 124, facing the child) in `Earl.tsx`, not from the export. His wings are separate shapes, so they flap in flight, each about where it joins the body (#361). He stands beside the next place, clear of every town and region name (`model/earl.ts`). When the child has completed the place he last stood at (this device remembers it), he flies from there to the next place (`model/earl-flight.ts`); with reduced motion he is simply there. In a zoomed region whose next place is in another region, he flies to, and stands by, that place's dot; when the dot is outside the region's view, that flight heads off the view toward it.
- Every outlined text, which is English in the export. The app draws Montenegrin.
- Its own decisions on the export's art:
  - **Zoomed in, every building is drawn the same size,** whatever size the export draws it: each takes the same room (`BUILDING_SIDE` in `build_map.py`, with no side longer than `BUILDING_LONGEST_SIDE`), so a slim statue is as big to the eye as a wide church.
  - **The whole map and a zoomed region are two levels.** The whole map shows each region's name and a dot per place. A region's screen shows its buildings, markers and names, at a size for that zoom.
  - **Coastal towns sit on the coastline,** just inland of their shore, instead of the export's markers out at sea with leader lines.
  - **Each town's number is on the town's very spot, with its name just above and its building behind the name.** The number never moves: the town's dot on the whole map and its number zoomed in are the same point. When towns are close, the name slides to one side by under half its width, so the number stays under it, and the building may sit a quarter of its width to one side behind the name; nothing covers another town's name, number or dot. A building keeps off the other regions where it can, but where Obala is narrow it cannot: Kotor's building stands mostly over Centralna Crna Gora, and Budva's partly. Budva's Dancer is the one building not behind its name: she stands on the shore just west of Budva's number, her rock at the water's edge (`ON_SHORE` in `build_map.py`).
  - **A place's card picture and its sticker show its own building alone,** standing on the town's very spot, over the map's land, sea and scenery: no other place's building and no decorations (`place-<id>` art in `public/maps/places/`, and each place's `spot` in the geometry).
  - **Place positions follow real geography where the export's are off.** Herceg Novi is at the mouth of the Bay of Kotor, Tivat on the east shore of Tivat's bay, and Kotor at the far end of its inlet (`COASTAL_TOWNS`).
  - **The region borders are redrawn:** one border per region, gently curved. Obala is the strip along the sea, its border with Centralna Crna Gora along the ridge behind the coast (`COAST_BORDER` in `build_map.py`): between Kotor and Cetinje, and behind Budva and Bar. That border is the border whatever the export's cuts: each region takes the other's land on its side of it. Skadarsko jezero belongs to Centralna Crna Gora and stops at the Albanian border. An export may draw a region as one path or as a group of them.
  - **Decorations that are not places are left out:** Perast, Sveti Stefan, Ostrog, the Millennium Bridge, and Tivat's palm island; and the fish and the turtle, drawn far bigger than the boats, and the middle boat. So are the title box and the rewards, which come later.
  - **Three places are drawn with art of our own** (`scripts/art`, `ART_REPLACEMENTS` in `build_map.py`) in place of the export's: Budva is the Dancer (Plesačica), the bronze statue on its rock on the shore by the old town, not an old town like Kotor's; Ulcinj a flamingo, from the flamingos of the Ulcinj Salina, not its mosque; and Tivat a yacht (jahta), from its marina at Porto Montenegro, not a palm island in a pool.
  - **The sea has no name on the map**, and the neighbours' names sit by their towns' latitude and longitude (`NEIGHBOUR_LABEL_CENTRES` in `build_map.py`): Hrvatska on Dubrovnik's coast north-west of Herceg Novi, Bosna i Hercegovina by Trebinje and Gacko, west of Nikšić.
  - **The waves are strewn over all the open sea**, a little apart from each other, the coast and the boats, instead of the export's one patch (`scatter_waves`).
  - **The neighbouring countries are one landscape with no borders between them**, muted and darker, with scenery like Montenegro's.
  - **The Bay of Kotor is redrawn from a real map** (`BAY_TRACE` in `build_map.py`), in place of the export's thin channel: Herceg Novi's shore, the Verige strait, the Risan and Kotor arms, and Tivat's bay with the Luštica peninsula. It is true to the map's coast from west to east but taller than life, and Kotor's inlet a little wider, so it shows; the Kotor arm ends where Kotor is against Tivat, Herceg Novi, Budva and Cetinje by their latitude and longitude. Herceg Novi, Tivat and Kotor sit on their real shores.
  - **Inland towns are moved to where they are** (`INLAND_TOWNS` in `build_map.py`), each at its latitude and longitude through the same fit as the coast: Cetinje inland north-east of Kotor and above Budva, where the export drew it further east; Podgorica, Danilovgrad, Nikšić and Berane, which it drew 3 to 6 km too far north; and Rožaje, 7 km to the south-west.

## Still open with the designers

- **Tablet sizes.** The previews use iPad 11" (1194 × 834 and 834 × 1194). The app fits the whole country, or the zoomed region, between the top bar, the side panel and the bottom nav on any screen, without scrolling; the muted surroundings fill the rest of the screen. On a short screen (a phone on its side) the next stop card and the level card's picture are left out, so the map has room.
- **Which completed decorations to show.**
- **Zoom states for the whole map and a region**, now that the app uses two levels.
- **Region display names.** The app uses the content's names (Obala, Centralna Crna Gora, Sjever i planine), not the export's English ones (The Coast, The Heartland, The Wild North).
