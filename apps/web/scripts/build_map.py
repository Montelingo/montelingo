"""Splits the Figma map export into the art the map shows and its geometry.

Usage (from apps/web):

    uv run --no-project --with shapely python scripts/build_map.py \
        path/to/montenegro-map.svg

The export follows the designers' map contract: every layer has a
lowercase-hyphen id and no transforms, so every coordinate is absolute in the
1600x1000 viewBox. The script writes:

- public/maps/base.svg: background, regions and scenery: the whole map.
- public/maps/fog-<region>.svg: one region's fog, shown while it is locked.
- public/maps/decorations-<region>.svg and places-<region>.svg: a region's
  decorations and its places' buildings, shown when the map zooms to it.
- src/features/map/model/map-geometry.ts: where the app draws what changes
  with state or language: each place's dot (on the whole map, and its
  marker's spot zoomed in) and, sized for its region's zoom, its marker, its
  name pill and its card (the building and name together); each region's
  outline, name point and focus (what the screen must show whole); the
  country's focus; the base art's box; and the sea's and neighbours' names.

Everything the app draws itself is left out of the art: markers, name pills,
region chips, completed flags, the guide eagle, the rewards and every
outlined text, which is English in the export.
"""

from __future__ import annotations

import colorsys
import copy
import json
import random
import re
import sys
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from math import sin
from pathlib import Path

from shapely.affinity import translate
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.geometry.base import BaseGeometry
from shapely.ops import nearest_points, unary_union

SVG_NS = "http://www.w3.org/2000/svg"
NS = f"{{{SVG_NS}}}"
ET.register_namespace("", SVG_NS)

WEB_ROOT = Path(__file__).resolve().parent.parent
MAPS_DIR = WEB_ROOT / "public" / "maps"
GEOMETRY_PATH = WEB_ROOT / "src" / "features" / "map" / "model" / "map-geometry.ts"

VIEW_BOX = (0, 0, 1600, 1000)

# Outlined English text in the background and title; the app draws its own.
REMOVED_IDS = {
    "neighbour-labels",
    "sea-label",
    "map-title-text",
    "map-title-text-2",
    "compass-text",
    "rewards",
    "guide-eagle",
    # The top bar sits where the map's title box was.
    "map-title",
    # Fewer buildings on the map, for a start, and none that is not a place.
    "decoration-coast-perast",
    "decoration-coast-sveti-stefan",
    "decoration-central-ostrog",
    "decoration-central-millennium-bridge",
    # The fish and the turtle are drawn far bigger than the boats, and one
    # boat is enough in the middle of the coast.
    "decoration-coast-fish-1",
    "decoration-coast-fish-2",
    "decoration-coast-fish-3",
    "decoration-coast-turtle",
    "decoration-coast-boat-1",
}

# Places drawn with art of our own in place of the export's, from
# scripts/art: each drawing's paths are moved and scaled into the export's
# box for that place, standing on its bottom. Budva is the Dancer
# (Plesačica), the statue on its rock on the beach, which everyone knows,
# instead of an old town like Kotor's; Ulcinj a flamingo, from the
# flamingos of the Ulcinj Salina, instead of its mosque; and Tivat a
# yacht (jahta), from its marina at Porto Montenegro, instead of a palm
# island in a pool, which has no place in its bay.
ART_REPLACEMENTS = {
    "budva": "budva-dancer.svg",
    "tivat": "tivat-yacht.svg",
    "ulcinj": "ulcinj-flamingo.svg",
}
ART_DIR = WEB_ROOT / "scripts" / "art"

# Where the neighbours' names go, centred, by their towns' latitude and
# longitude through the same fit as Montenegro's (the export puts them far
# off): Croatia on Dubrovnik's coast just north-west of Herceg Novi, Bosnia
# and Herzegovina inland west of Gacko, where its long name clears
# Montenegro's real border.
NEIGHBOUR_LABEL_CENTRES = {
    "croatia": (400, 478),
    "bosnia-herzegovina": (410, 250),
}

# Places drawn without their art: only their marker and name, where the place
# is. Every place has its art now.
HIDDEN_ART: set[str] = set()

# Every place stands where it really is (#409): its latitude and longitude,
# the town's centre, through GEO_FIT. Skadar Lake's is the middle of the
# lake's Montenegrin half. The Bay of Kotor's towns are in BAY_TOWNS.
PLACE_COORDINATES = {
    "budva": (42.2911, 18.8403),
    "bar": (42.0931, 19.1003),
    "ulcinj": (41.9294, 19.2244),
    "cetinje": (42.3906, 18.9142),
    "podgorica": (42.4411, 19.2636),
    "danilovgrad": (42.5538, 19.1077),
    "niksic": (42.7731, 18.9445),
    "skadar-lake": (42.2500, 19.2000),
    "durmitor": (43.1542, 19.1236),
    "pljevlja": (43.3567, 19.3584),
    "bijelo-polje": (43.0383, 19.7476),
    "kolasin": (42.8223, 19.5165),
    "berane": (42.8425, 19.8733),
    "rozaje": (42.8442, 20.1664),
}

# Longitude and latitude to the map's viewBox: a least-squares fit of the
# export's inland towns (Podgorica, Danilovgrad, Nikšić, Berane, Rožaje),
# which it draws within 3 units (about 600 m) of it. One unit is about 205 m.
# x = a·lon + b·lat + c, y = d·lon + e·lat + f.
GEO_FIT = ((402.792, 3.499, -7080.784), (1.514, -559.783, 24373.193))


def geo_point(latitude: float, longitude: float) -> tuple[float, float]:
    """Where a latitude and longitude are on the map, through GEO_FIT."""
    (a, b, c), (d, e, f) = GEO_FIT
    return (a * longitude + b * latitude + c, d * longitude + e * latitude + f)


# Montenegro's real border and the border between its northern and central
# municipalities (Sjever and Centralna Crna Gora), in latitude and longitude
# (scripts/geo/montenegro.json, from Natural Earth). The export draws the
# coast true to the map but the north and the inland border freely, so the
# northern towns stood near the edge of the land or past it.
REAL_BORDERS = json.loads((WEB_ROOT / "scripts" / "geo" / "montenegro.json").read_text())
# South of this line (its y in the map) the export's own border is kept: the
# coast, the Bay of Kotor and Skadar Lake, which it draws true already. North
# of it the border is the real one, through GEO_FIT.
DRAWN_BORDER_FROM_Y = 560


# The coast's towns stand on the drawn shore, at the point of it nearest to
# where each really is: the map's coast is drawn freely, so a town's real
# place can fall a little out to sea or inland.
SHORE_REGIONS = {"coast"}

# The Bay of Kotor is traced from a real map and drawn taller than life
# (BAY_TRACE), so its towns stand where they are on that trace, in its
# pixels, not through GEO_FIT: Herceg Novi on the north shore of the mouth,
# Tivat halfway down the east shore of Tivat's bay, Kotor at the far end of
# its arm. Each is a point just off its shore, which the shore takes.
BAY_TOWNS = {
    "herceg-novi": (30, 396),
    "tivat": (355, 422),
    "kotor": (488, 437),
}
# Places whose building and name stand on the water, away from the town's
# dot, in BAY_TRACE's pixels: Tivat's is its marina's yacht, out in Tivat's
# bay, its name just under it.
ON_THE_WATER = {"tivat": (277, 498)}

# The regions' fill and their white border, redrawn from each region's merged
# outline: the export draws a region in pieces, each with its own border, so
# an old boundary between two pieces showed as a second border.
REGION_BORDER_WIDTH = 2.6

# Decorations that are buildings, drawn smaller when zoomed in like the
# places' buildings. The rest (boats, fish, mountains, forest) keep their size.
BUILDING_DECORATIONS = {
    "decoration-central-ostrog",
    "decoration-central-millennium-bridge",
    "decoration-north-tara-bridge",
}


def main(export_path: Path) -> None:
    root = ET.parse(export_path).getroot()
    tree_map = find(root, "montenegro-map")
    by_id = {el.get("id"): el for el in tree_map.iter() if el.get("id")}
    for place, art_file in ART_REPLACEMENTS.items():
        replace_art(by_id[f"illustration-{place}"], ART_DIR / art_file)

    regions = [
        el.get("id").removeprefix("region-")
        for el in tree_map
        if re.fullmatch(r"region-[a-z-]+", el.get("id") or "")
    ]

    geometry = {
        "viewBox": list(VIEW_BOX),
        "compassLetter": bbox_of(by_id["compass-text"]),
        "neighbours": {
            name: centred(box, NEIGHBOUR_LABEL_CENTRES[name])
            if name in NEIGHBOUR_LABEL_CENTRES
            else box
            for name, box in (
                (
                    el.get("id").removeprefix("neighbor-label-").removeprefix("neighbour-label-"),
                    bbox_of(el),
                )
                for el in by_id["neighbour-labels"]
            )
        },
        "regions": {},
        "locations": {},
    }

    drawn_country = realign_country(by_id)
    bay_land, bay_water = reshape_bay(by_id)
    # Only Montenegro's part of the lake: the export draws all of it, half in
    # Albania, outside the region's fog.
    lake = polygon_of(by_id["skadar-lake-water"]).intersection(polygon_of(by_id["country-outline"]))
    by_id["skadar-lake-water"].set("d", path_data(lake))
    shapes = {region: merged(by_id[f"region-{region}-shape"]) for region in regions}
    shapes["coast"] = unary_union([shapes["coast"], bay_land])
    shapes = {region: tidy(shape.difference(bay_water)) for region, shape in shapes.items()}
    for region, shape in shapes.items():
        # The lake is the central region's: no other region reaches under it.
        if by_id[f"region-{region}"].find(".//*[@id='skadar-lake-water']") is None:
            shapes[region] = shape.difference(lake)
    country = polygon_of(by_id["country-outline"])
    fit_regions_to_country(shapes, country, lake)
    move_strips(shapes)
    geometry["focus"] = focus_box(bounds_box(country))
    shapes = naturalise(shapes, keep=[country.exterior, lake.boundary])
    for region, shape in shapes.items():
        redraw_region(by_id[f"region-{region}-shape"], shape)
    # Drawn over every region, so no region's fill covers it.
    lake_element = by_id["skadar-lake-water"]
    parent_of(tree_map, lake_element).remove(lake_element)
    tree_map.insert(list(tree_map).index(by_id[f"region-{regions[-1]}"]) + 1, lake_element)
    neighbours = unary_union(
        [
            polygon
            for group in ("neighbours", "neighbours-extend-west", "neighbours-extend-east")
            if group in by_id
            for polygon in polygons_of(by_id[group])
        ]
    )
    names = place_names()
    region_names = place_names("regions")
    # Each region's places are laid out once every region's dots are known:
    # zoomed in, the other regions' towns still show as dots.
    prepared: dict[str, tuple[ET.Element, dict, dict, dict, RegionRoom]] = {}
    for region in regions:
        group = by_id[f"region-{region}"]
        shape = shapes[region]
        outline = list(largest(shape).exterior.coords)
        # Where its land meets the sea: its edge, less where it meets another
        # region, a neighbouring country or the lake.
        others = unary_union([other for name, other in shapes.items() if name != region])
        coastline = (
            shape.boundary.difference(others.buffer(3))
            .difference(neighbours.buffer(3))
            .difference(lake.buffer(3))
        )
        # The fog's veil follows the region's border as drawn here; its
        # clouds stay where the export puts them.
        veil = by_id.get(f"fog-veil-{region}")
        if veil is not None:
            veil.set("d", path_data(shape))
        # The coast is never locked, and an export may leave its fog out:
        # then its fog-coast.svg is kept as it is.
        if f"overlay-fog-{region}" in by_id:
            write_svg(MAPS_DIR / f"fog-{region}.svg", wrap(by_id[f"overlay-fog-{region}"]))

        places = new_svg()
        arts: dict[str, dict[str, float]] = {}
        dots: dict[str, tuple[float, float]] = {}
        spots: dict[str, tuple[float, float]] = {}
        shifts: dict[str, tuple[float, float]] = {}
        for location_group in [el for el in group if (el.get("id") or "").startswith("location-")]:
            location = location_group.get("id").removeprefix("location-")
            # The marker sits beside its place's art, so the leader lines that
            # joined art and marker in the export are not drawn.
            visual = copy.deepcopy(by_id[f"location-{location}-visual"])
            removed = {f"label-{location}", f"leader-line-{location}", *REMOVED_IDS}
            if location in HIDDEN_ART:
                art = bbox_of(by_id[f"illustration-{location}"])
                removed.add(f"illustration-{location}")
            remove_ids(visual, removed)
            places.append(visual)
            if location not in HIDDEN_ART:
                art = bbox_of(find(visual, f"illustration-{location}"))
            centre = (art["x"] + art["width"] / 2, art["y"] + art["height"] / 2)
            dot = (
                bay_point(BAY_TOWNS[location])
                if location in BAY_TOWNS
                else geo_point(*PLACE_COORDINATES[location])
            )
            if region in SHORE_REGIONS and not coastline.is_empty:
                shore = nearest_points(coastline, Point(dot))[0]
                dot = (shore.x, shore.y)
            dots[location] = dot
            # The building and name stand on the town's dot, or on the water.
            spot = bay_point(ON_THE_WATER[location]) if location in ON_THE_WATER else dot
            spots[location] = spot
            # Each place takes its building with it to where it stands.
            shifts[location] = (spot[0] - centre[0], spot[1] - centre[1])
            art = moved(art, shifts[location])
            if location in HIDDEN_ART:
                # Nothing is drawn: only the place's marker and name.
                art = {"x": spot[0], "y": spot[1], "width": 0, "height": 0}
            arts[location] = art
        region_box = union([bounds_box(shape), *arts.values()])
        view = zoom_view(region_box)
        scale = min(1.0, view["width"] / VIEW_BOX[2] * ZOOMED_SIZE)

        # Zoomed in, the buildings would be drawn as much larger as the zoom;
        # each shrinks around its own centre by the same scale as the markers
        # and names, so it looks about the size it has on the whole map.
        for location in arts:
            if location not in HIDDEN_ART:
                illustration = find(places, f"illustration-{location}")
                arts[location] = shrink(
                    illustration, building_scale(illustration, scale), shifts[location]
                )
        decorations = wrap(by_id[f"decorations-{region}"])
        remove_ids(decorations, REMOVED_IDS)
        for decoration in decorations.iter():
            if decoration.get("id") in BUILDING_DECORATIONS:
                shrink(decoration, scale)
        write_svg(MAPS_DIR / f"decorations-{region}.svg", decorations)
        geometry["regions"][region] = {
            "outline": path_data(shape),
            "name": name_point(outline, region_names.get(region, region)),
            "focus": focus_box(region_box),
            "scale": r2(scale),
        }
        prepared[region] = (
            places,
            arts,
            dots,
            spots,
            RegionRoom(scale=scale),
        )

        # Places, fog, decorations and chips are drawn in their own layers.
        for child in list(group):
            child_id = child.get("id") or ""
            if child_id.startswith(("location-", "overlay-fog-", "status-region-", "decorations-")):
                group.remove(child)

    for region, (places, arts, dots, spots, room) in prepared.items():
        laid_out = layout_places(arts, spots, names, room)
        for location, placed in laid_out.items():
            if location not in HIDDEN_ART:
                illustration = find(places, f"illustration-{location}")
                drawn = bbox_of(illustration)
                art = placed["art"]
                shrink(
                    illustration,
                    building_scale(illustration, room.scale),
                    (
                        art["x"] + art["width"] / 2 - (drawn["x"] + drawn["width"] / 2),
                        art["y"] + art["height"] / 2 - (drawn["y"] + drawn["height"] / 2),
                    ),
                )
        write_svg(MAPS_DIR / f"places-{region}.svg", places)
        for location, placed in laid_out.items():
            geometry["locations"][location] = {
                "regionId": region,
                # The content's name, which the pill is sized for: the welcome
                # screens' map (MapArt) shows it without the content.
                "name": names[location],
                "dot": {"cx": r2(dots[location][0]), "cy": r2(dots[location][1])},
                **placed,
                # The close-up stands where the building does, over its name.
                "spot": write_close_up(
                    location,
                    find(places, f"illustration-{location}"),
                    (
                        placed["art"]["x"] + placed["art"]["width"] / 2,
                        placed["art"]["y"] + placed["art"]["height"],
                    ),
                    room,
                ),
            }

    surroundings = replace_neighbours(
        by_id, tree_map, country, geometry["neighbours"], bay_water, drawn_country
    )
    scatter_waves(by_id, unary_union([country, surroundings]))
    remove_ids(tree_map, REMOVED_IDS)
    base = new_svg(BASE_BOX)
    base.append(copy.deepcopy(tree_map))
    write_svg(MAPS_DIR / "base.svg", base)
    geometry["baseBox"] = list(BASE_BOX)
    write_geometry(geometry)


# Zoomed in on a region, the markers and names are drawn this much larger on
# screen than the whole map would draw them, and shrink in the map's own units
# by the zoom: so they never crowd, and stay big enough for small fingers.
ZOOMED_SIZE = 1.15
# Zoomed in, every place's building is drawn the same size, whatever size
# the export draws it: as much room as a square this wide in the map's units
# at the whole map's zoom, shrunk with the markers and names by the region's
# zoom. So a slim statue is as big to the eye as a wide church; no side is
# longer than BUILDING_LONGEST_SIDE.
BUILDING_SIDE = 52
BUILDING_LONGEST_SIDE = 72


def building_scale(illustration: ET.Element, scale: float) -> float:
    """How much `illustration`, as the export draws it, is scaled to take
    BUILDING_SIDE's square of room at the region's `scale`."""
    box = bbox_of(illustration)
    size = min(
        BUILDING_SIDE / (box["width"] * box["height"]) ** 0.5,
        BUILDING_LONGEST_SIDE / max(box["width"], box["height"]),
    )
    return scale * size


# Room around a region's outline and buildings when the map zooms to it.
ZOOM_PADDING = 50


def focus_box(box: dict[str, float]) -> dict[str, float]:
    """What the app fits on the screen: `box` with some room, at its own shape."""
    return {
        "x": r2(box["x"] - ZOOM_PADDING),
        "y": r2(box["y"] - ZOOM_PADDING),
        "width": r2(box["width"] + ZOOM_PADDING * 2),
        "height": r2(box["height"] + ZOOM_PADDING * 2),
    }


def zoom_view(box: dict[str, float]) -> dict[str, float]:
    """A region's box with some room, widened to the map's shape and kept on it:
    how much a 16:10 screen zooms in on it, which sizes the buildings."""
    _, _, map_width, map_height = VIEW_BOX
    ratio = map_width / map_height
    x = box["x"] - ZOOM_PADDING
    y = box["y"] - ZOOM_PADDING
    width = box["width"] + ZOOM_PADDING * 2
    height = box["height"] + ZOOM_PADDING * 2
    if width / height < ratio:
        wider = height * ratio
        x, width = x - (wider - width) / 2, wider
    else:
        taller = width / ratio
        y, height = y - (taller - height) / 2, taller
    width, height = min(width, map_width), min(height, map_height)
    x = min(max(x, 0), map_width - width)
    y = min(max(y, 0), map_height - height)
    return {"x": r2(x), "y": r2(y), "width": r2(width), "height": r2(height)}


# A region's name on the whole map, as MontenegroMap.tsx draws it: this size,
# on two lines when it is longer than this many letters.
REGION_NAME_SIZE = 34
REGION_NAME_WRAP = 12


def name_lines(name: str) -> list[str]:
    """The name on one line, or on two split at the space nearest its middle."""
    if len(name) <= REGION_NAME_WRAP or " " not in name:
        return [name]
    spaces = [i for i, c in enumerate(name) if c == " "]
    split = min(spaces, key=lambda i: abs(i - len(name) / 2))
    return [name[:split], name[split + 1 :]]


def name_point(polygon: list[tuple[float, float]], name: str) -> dict[str, float]:
    """Where a region's name fits inside it, as far from its edges as can be.

    Its centre, with room for the lock before it. Falls back to the roomiest
    point when the name fits nowhere whole.
    """
    lines = name_lines(name)
    width = max(len(line) for line in lines) * REGION_NAME_SIZE * 0.55 + 40
    height = len(lines) * REGION_NAME_SIZE * 1.1
    xs = [x for x, _ in polygon]
    ys = [y for _, y in polygon]
    best, best_room = None, -1.0
    steps = 60
    for i in range(1, steps):
        for j in range(1, steps):
            cx = min(xs) + (max(xs) - min(xs)) * i / steps
            cy = min(ys) + (max(ys) - min(ys)) * j / steps
            corners = [
                (cx + dx * width / 2, cy + dy * height / 2)
                for dx in (-1, 0, 1)
                for dy in (-1, 0, 1)
            ]
            if not all(inside(corner, polygon) for corner in corners):
                continue
            room = min(edge_distance((cx, cy), a, b) for a, b in edges(polygon))
            if room > best_room:
                best, best_room = {"x": r2(cx), "y": r2(cy)}, room
    return best or interior_point(polygon)



def shrink(
    element: ET.Element, scale: float, shift: tuple[float, float] = (0, 0)
) -> dict[str, float]:
    """Scales `element` by `scale` around its centre, then moves it by
    `shift`; returns its new box."""
    box = bbox_of(element)
    cx = box["x"] + box["width"] / 2
    cy = box["y"] + box["height"] / 2
    dx, dy = shift
    element.set(
        "transform",
        f"translate({r2(cx + dx)} {r2(cy + dy)}) scale({r2(scale)}) "
        f"translate({r2(-cx)} {r2(-cy)})",
    )
    width, height = box["width"] * scale, box["height"] * scale
    return {
        "x": r2(cx + dx - width / 2),
        "y": r2(cy + dy - height / 2),
        "width": r2(width),
        "height": r2(height),
    }


# Borders between two regions, as (from, to, area): of the two regions'
# land, everything inside `area` is `to`'s and the rest `from`'s, wherever
# the export cuts them. Obala is a strip along the sea: the border with
# Centralna Crna Gora runs from above the Bay of Kotor down to the Albanian
# border, along the ridge behind the coast, between Kotor and Cetinje and
# behind Budva and Bar (north-east of it is Centralna's).
COAST_BORDER = [
    (480, 574),
    (541, 573),
    (585, 585),
    (625, 601),
    (650, 628),
    (664, 654),
    (690, 694),
    (717, 733),
    (740, 755),
    (763, 776),
    (790, 805),
    (817, 833),
    (845, 866),
    (872, 905),
    (883, 931),
    (900, 1000),
]

# Sjever and Centralna Crna Gora meet where their municipalities really do
# (REAL_BORDERS), from the Albanian border by Plav west of Kolašin, between
# Nikšić and Šavnik, to the Bosnian border by Plužine: everything north of
# it, and east of where it meets Albania, is Sjever's.
NORTH_BORDER = [geo_point(*point) for point in REAL_BORDERS["northCentralBorder"]]


def north_area() -> list[tuple[float, float]]:
    """Sjever's side of NORTH_BORDER, carried on past the country's edges."""
    east, west = NORTH_BORDER[0], NORTH_BORDER[-1]
    return [
        (west[0] - 300, west[1]),
        *reversed(NORTH_BORDER),
        (east[0], 1300),
        (1900, 1300),
        (1900, -300),
        (west[0] - 300, -300),
    ]


REGION_STRIPS = [
    ("central", "north", north_area()),
    ("coast", "central", [(480, 0), *COAST_BORDER, (1600, 1000), (1600, 0)]),
]


# The Bay of Kotor, which the export draws as a thin channel, traced from a
# real map (in that map's pixels, west to east along the north shore, then
# back along the south): Herceg Novi's shore, the Verige strait, the Risan
# and Kotor arms (Kotor at the far end of its arm), and Tivat's bay with the
# Luštica peninsula below it. Its mouth runs on out to sea, past the coast,
# and Kotor's inlet is a little wider than life, to show between its shores.
# The Kotor arm ends where Kotor is against Tivat, Herceg Novi, Budva and
# Cetinje by their latitude and longitude, not further south, as the map
# draws the bay taller than life.
BAY_TRACE = [
    (-60, 385), (0, 392), (60, 392), (110, 396), (140, 405), (165, 410), (200, 400),
    (240, 395), (280, 385), (300, 370), (316, 352), (322, 338), (300, 315), (278, 302),
    (290, 290), (312, 268), (332, 235), (345, 236), (352, 262), (348, 295), (352, 316),
    (410, 311), (468, 298), (468, 335), (470, 370), (482, 400), (496, 428), (498, 442),
    (478, 442), (468, 428), (458, 408), (445, 379), (430, 359), (392, 343), (345, 338),
    (336, 350), (332, 362), (338, 385), (348, 410), (356, 432), (370, 460), (385, 476),
    (386, 495), (372, 506), (340, 492), (300, 482), (260, 472), (200, 466), (150, 456),
    (110, 447), (88, 455), (80, 470), (-60, 475),
]
# The trace's mouth, on Herceg Novi's shore: its y in the real map's pixels.
BAY_MOUTH_Y = 395
# Where the trace's mouth (0, BAY_MOUTH_Y) goes on the map, and its scale:
# true to the map's coast from west to east (Herceg Novi to Kotor), but
# taller than life, since the map squashes the coast from north to south.
BAY_ORIGIN = (526, 648)
BAY_SCALE = (0.22, 0.3)
# Straits narrower than this, in the map's units, would close under the
# coast's ink line.
BAY_MIN_WIDTH = 4
# The export's own channel, filled in as land before the bay is cut.
BAY_OLD_CHANNEL = {"x": 528, "y": 630, "width": 112, "height": 58}


def bay_point(point: tuple[float, float]) -> tuple[float, float]:
    """A point of BAY_TRACE's real map, in the map's viewBox."""
    (ox, oy), (sx, sy) = BAY_ORIGIN, BAY_SCALE
    return (ox + point[0] * sx, oy + (point[1] - BAY_MOUTH_Y) * sy)


def realign_country(by_id: dict) -> BaseGeometry:
    """Redraws the country's outline and its shadow along its real border
    north of DRAWN_BORDER_FROM_Y, keeping the export's south of it, and
    returns the export's own outline."""
    outline = by_id["country-outline"]
    drawn = polygon_of(outline)
    shadow_element = by_id["country-shadow"]
    shadow = polygon_of(shadow_element)
    dx = shadow.bounds[0] - drawn.bounds[0]
    dy = shadow.bounds[1] - drawn.bounds[1]
    real = Polygon([geo_point(*point) for point in REAL_BORDERS["country"]]).buffer(0)
    left, _, right, bottom = unary_union([drawn, real]).bounds
    south = box_polygon(
        {
            "x": left - 10,
            "y": DRAWN_BORDER_FROM_Y,
            "width": right - left + 20,
            "height": bottom - DRAWN_BORDER_FROM_Y + 10,
        }
    )
    country = largest(tidy(unary_union([drawn.intersection(south), real.difference(south)])))
    outline.set("d", path_data(country))
    shadow_element.set("d", path_data(translate(country, dx, dy)))
    return drawn


def fit_regions_to_country(shapes: dict, country: BaseGeometry, lake: BaseGeometry) -> None:
    """The regions as the export cuts them, fitted to the realigned country:
    north of DRAWN_BORDER_FROM_Y, land past the real border is no one's, and
    land the export left out is Sjever's, until REGION_STRIPS gives each
    region its own side."""
    realigned = box_polygon(
        {
            "x": -BASE_MARGIN,
            "y": -BASE_MARGIN,
            "width": BASE_BOX[2],
            "height": BASE_MARGIN + DRAWN_BORDER_FROM_Y,
        }
    )
    outside = realigned.difference(country)
    for region, shape in shapes.items():
        shapes[region] = tidy(shape.difference(outside))
    missing = (
        country.intersection(realigned)
        .difference(unary_union(list(shapes.values())))
        .difference(lake)
    )
    shapes["north"] = tidy(unary_union([shapes["north"], missing]))


def reshape_bay(by_id: dict) -> tuple[BaseGeometry, BaseGeometry]:
    """Redraws the Bay of Kotor in the country's outline and its shadow, and
    returns the land filled in and the bay's water, for the regions."""
    outline = by_id["country-outline"]
    country = polygon_of(outline)
    shadow_element = by_id["country-shadow"]
    shadow = polygon_of(shadow_element)
    dx = shadow.bounds[0] - country.bounds[0]
    dy = shadow.bounds[1] - country.bounds[1]
    water = Polygon([bay_point(point) for point in BAY_TRACE]).buffer(
        BAY_MIN_WIDTH / 2
    )
    filled = country.convex_hull.intersection(box_polygon(BAY_OLD_CHANNEL)).difference(country)
    reshaped = largest(unary_union([country, filled]).difference(water))
    outline.set("d", path_data(reshaped))
    # The land's shadow falls on the open sea, not into the bay.
    shadow_element.set("d", path_data(translate(reshaped, dx, dy).difference(water)))
    return filled, water


def move_strips(shapes: dict) -> None:
    """Each border in REGION_STRIPS is the border, whatever the export's
    cuts: `from` gives `to` everything inside `area`, and `to` gives `from`
    everything outside it."""
    for giver, taker, area in REGION_STRIPS:
        given = Polygon(area)
        both = unary_union([shapes[giver], shapes[taker]])
        shapes[giver] = tidy(both.difference(given))
        shapes[taker] = tidy(both.intersection(given))


def tidy(shape):
    """`shape` with hairline seams closed and slivers dropped."""
    return shape.buffer(0.5, join_style="mitre").buffer(-0.5, join_style="mitre")


# The borders between regions, drawn as straight lines in the export, bend
# gently instead: every point of a border moves by a smooth wave of the map
# (this far at most, in map units), the same for both regions that share it,
# so they still meet. The country's own border, the coast and the lake's shore
# stay put; a border bends less the nearer it comes to them.
BORDER_WAVE = 5.0
BORDER_STEP = 3.0
BORDER_EASE = 14.0


def wave(x: float, y: float) -> tuple[float, float]:
    dx = sin(x / 31 + y / 19) + 0.5 * sin(y / 11 - x / 23 + 1.7)
    dy = sin(x / 23 - y / 29 + 2.1) + 0.5 * sin(x / 13 + y / 17 + 0.4)
    return dx * BORDER_WAVE / 1.5, dy * BORDER_WAVE / 1.5


def naturalise(shapes: dict, keep: list) -> dict:
    fixed = unary_union(keep)

    def bend(ring) -> list[tuple[float, float]]:
        coords = list(ring.coords)
        points = []
        for (x1, y1), (x2, y2) in zip(coords, coords[1:], strict=False):
            length = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
            steps = max(1, int(length / BORDER_STEP + 0.999))
            for step in range(steps):
                f = step / steps
                x, y = x1 + (x2 - x1) * f, y1 + (y2 - y1) * f
                ease = min(1.0, max(0.0, (fixed.distance(Point(x, y)) - 1) / BORDER_EASE))
                dx, dy = wave(x, y)
                points.append((x + dx * ease, y + dy * ease))
        return points

    bent = {}
    for region, shape in shapes.items():
        polygons = shape.geoms if isinstance(shape, MultiPolygon) else [shape]
        bent[region] = tidy(
            unary_union(
                [
                    Polygon(
                        bend(polygon.exterior), [bend(hole) for hole in polygon.interiors]
                    ).buffer(0)
                    for polygon in polygons
                ]
            )
        )
    return bent


# The land around Montenegro: one landscape with no borders between the
# countries (the export's were not accurate), muted and darker than
# Montenegro's so it reads as out of play. Scenery like Montenegro's is
# scattered over it.
NEIGHBOUR_PARTS = (
    "neighbours",
    "neighbours-extend-west",
    "neighbours-extend-east",
    "coastline-extend-west",
)
SURROUNDING_LAND = "#A9DE6F"
SURROUNDING_SPACING = 46
SURROUNDING_CLEARANCE = 14


def muted(colour: str | None) -> str | None:
    """`colour` as the surroundings draw it: much greyer and darker."""
    if colour == "white":
        colour = "#FFFFFF"
    if colour is None or not colour.startswith("#"):
        return colour
    r, g, b = (int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5))
    h, lightness, saturation = colorsys.rgb_to_hls(r, g, b)
    r, g, b = colorsys.hls_to_rgb(h, lightness * 0.72 + 0.04, saturation * 0.25)
    return "#" + "".join(f"{round(v * 255):02X}" for v in (r, g, b))


def mute_element(element: ET.Element) -> None:
    for el in element.iter():
        for attribute in ("fill", "stroke"):
            if el.get(attribute) not in (None, "none"):
                el.set(attribute, muted(el.get(attribute)))
        el.attrib.pop("id", None)


def bounds_box(shape: BaseGeometry) -> dict[str, float]:
    """`shape`'s bounding box, as a box."""
    left, top, right, bottom = shape.bounds
    return {"x": left, "y": top, "width": right - left, "height": bottom - top}


def box_polygon(box: dict[str, float], pad: float = 0) -> Polygon:
    left, top = box["x"] - pad, box["y"] - pad
    right, bottom = box["x"] + box["width"] + pad, box["y"] + box["height"] + pad
    return Polygon([(left, top), (right, top), (right, bottom), (left, bottom)])


def scatter_waves(by_id: dict, land: BaseGeometry) -> None:
    """The export's waves are bunched in one patch of sea: as many again are
    strewn over all the open sea instead, each a little apart from the
    others, the coast and the boats."""
    group = by_id["animation-sea-waves"]
    template = by_id["wave-01"]
    box = bbox_of(template)
    for wave_element in list(group):
        group.remove(wave_element)
    boats = [
        box_polygon(bbox_of(by_id[boat]), 10)
        for boat in ("decoration-coast-boat-2", "decoration-coast-boat-3")
        if boat in by_id
    ]
    room = (
        box_polygon(dict(zip(("x", "y", "width", "height"), BASE_BOX, strict=True)))
        .difference(land.buffer(WAVE_CLEARANCE))
        .difference(unary_union(boats))
    )
    defs = ET.SubElement(group, f"{NS}defs")
    piece = copy.deepcopy(template)
    piece.set("id", "wave")
    piece.attrib.pop("opacity", None)
    # The export's wave takes its "no fill" from the export's root; in the
    # defs it must say so itself, or its curve is filled black.
    piece.set("fill", "none")
    defs.append(piece)
    rng = random.Random(11)
    x0, y0, width, height = BASE_BOX
    for row, gy in enumerate(range(y0, y0 + height, WAVE_SPACING[1])):
        # Every other row half a step along, so the waves never line up.
        offset = WAVE_SPACING[0] / 2 if row % 2 else 0
        for gx in range(x0, x0 + width, WAVE_SPACING[0]):
            x = gx + offset + rng.uniform(-0.3, 0.3) * WAVE_SPACING[0]
            y = gy + rng.uniform(-0.3, 0.3) * WAVE_SPACING[1]
            footprint = box_polygon({"x": x, "y": y, "width": box["width"], "height": box["height"]})
            if not room.contains(footprint) or rng.random() < 0.25:
                continue
            ET.SubElement(
                group,
                f"{NS}use",
                {
                    "href": "#wave",
                    "opacity": template.get("opacity", "1"),
                    "transform": f"translate({r2(x - box['x'])} {r2(y - box['y'])})",
                },
            )


# How far apart the waves are strewn, across and down, and how far they keep
# from the land.
WAVE_SPACING = (78, 52)
WAVE_CLEARANCE = 22


def replace_neighbours(
    by_id: dict,
    tree_map: ET.Element,
    country: BaseGeometry,
    labels: dict,
    bay_water: BaseGeometry,
    drawn_country: BaseGeometry,
) -> BaseGeometry:
    """Redraws the neighbouring countries as one muted land with scenery
    strewn over it; returns that land. Where the export drew Montenegro but
    its real border does not reach (`drawn_country`), the neighbours' land
    goes on."""
    parts = [by_id[part] for part in NEIGHBOUR_PARTS if part in by_id]
    background = parent_of(tree_map, parts[0])
    index = list(background).index(parts[0])
    shapes = []
    for part in parts:
        if part.tag == f"{NS}rect":
            shapes.append(box_polygon(rect_of(part)))
        elif part.get("fill") not in (None, "none") or part.tag == f"{NS}g":
            shapes += [shape for shape in polygons_of(part) if shape.area > 1]
        parent_of(tree_map, part).remove(part)
    shapes.append(drawn_country)
    view = box_polygon({"x": 0, "y": 0, "width": VIEW_BOX[2], "height": VIEW_BOX[3]})
    land = (
        extruded(tidy(unary_union(shapes)).intersection(view))
        .difference(country)
        .difference(bay_water)
    )
    sea = by_id["sea"]
    for key, value in zip(("x", "y", "width", "height"), BASE_BOX, strict=True):
        sea.set(key, str(value))

    group = ET.Element(f"{NS}g", {"id": "surroundings"})
    ET.SubElement(
        group,
        f"{NS}path",
        {
            "d": path_data(land),
            "fill": muted(SURROUNDING_LAND),
            "stroke": muted("#2B2D42"),
            "stroke-width": "2",
            "stroke-linejoin": "round",
        },
    )
    templates = [el for scenery in ("scenery-north", "scenery-central") for el in by_id[scenery]]
    trees = [el for el in templates if el.get("id", "").startswith("tree")]
    others = [el for el in templates if not el.get("id", "").startswith("tree")]
    keep_out = unary_union(
        [country.buffer(SURROUNDING_CLEARANCE)] + [box_polygon(box, 12) for box in labels.values()]
    )
    room = land.buffer(-4).difference(keep_out)
    rng = random.Random(7)
    # Each piece is drawn once, muted, and placed by reference.
    defs = ET.SubElement(group, f"{NS}defs")
    piece_ids = {}
    for number, template in enumerate(templates):
        piece = copy.deepcopy(template)
        mute_element(piece)
        for el in piece.iter():
            el.attrib.pop("id", None)
        piece.set("id", f"scenery-piece-{number}")
        defs.append(piece)
        piece_ids[id(template)] = piece.get("id")
    scenery = ET.SubElement(group, f"{NS}g")
    x0, y0, width, height = BASE_BOX
    for gy in range(y0, y0 + height, SURROUNDING_SPACING):
        for gx in range(x0, x0 + width, SURROUNDING_SPACING):
            template = rng.choice(others if rng.random() < 0.18 else trees)
            box = bbox_of(template)
            scale = rng.uniform(0.75, 1.15)
            x = gx + rng.uniform(0, SURROUNDING_SPACING)
            y = gy + rng.uniform(0, SURROUNDING_SPACING)
            footprint = box_polygon(
                {"x": x, "y": y, "width": box["width"] * scale, "height": box["height"] * scale}
            )
            if not room.contains(footprint) or rng.random() < 0.3:
                continue
            ET.SubElement(
                scenery,
                f"{NS}use",
                {
                    "href": f"#{piece_ids[id(template)]}",
                    "transform": f"translate({r2(x - box['x'] * scale)} "
                    f"{r2(y - box['y'] * scale)}) scale({r2(scale)})",
                },
            )
    background.insert(index, group)
    return land


# The surroundings go on past the export's edges this far on every side, so
# the art fills a screen of any shape around the country.
BASE_MARGIN = 800
BASE_BOX = (
    -BASE_MARGIN,
    -BASE_MARGIN,
    VIEW_BOX[2] + BASE_MARGIN * 2,
    VIEW_BOX[3] + BASE_MARGIN * 2,
)


# How far inside the export's edges the land is read: its land can stop
# just short of an edge.
EDGE_INSET = 3


def extruded(land: BaseGeometry) -> BaseGeometry:
    """`land` (inside the export) carried on straight past each edge of the
    export to BASE_BOX's: land where the edge is land, sea where it is sea."""
    _, _, width, height = VIEW_BOX
    margin = BASE_MARGIN
    pieces = [land]
    # Each edge, read a little inside it, and the strip beyond it it extends
    # into.
    inset = EDGE_INSET
    for edge, along_x, low, high in (
        (((0, inset), (width, inset)), True, -margin, inset),
        (
            ((0, height - inset), (width, height - inset)),
            True,
            height - inset,
            height + margin,
        ),
        (((inset, 0), (inset, height)), False, -margin, inset),
        (
            ((width - inset, 0), (width - inset, height)),
            False,
            width - inset,
            width + margin,
        ),
    ):
        on_edge = land.intersection(LineString(edge))
        for segment in getattr(on_edge, "geoms", [on_edge]):
            if segment.is_empty or segment.length == 0:
                continue
            a, b = segment.bounds[0:2], segment.bounds[2:4]
            if along_x:
                pieces.append(Polygon([(a[0], low), (b[0], low), (b[0], high), (a[0], high)]))
            else:
                pieces.append(Polygon([(low, a[1]), (high, a[1]), (high, b[1]), (low, b[1])]))
    # The corners, beyond two edges, take the corner's own land or sea.
    for cx, cy in ((0, 0), (width, 0), (0, height), (width, height)):
        if land.distance(Point(cx, cy)) < EDGE_INSET * 2:
            x = -margin if cx == 0 else width
            y = -margin if cy == 0 else height
            pieces.append(box_polygon({"x": x, "y": y, "width": margin, "height": margin}))
    return unary_union([piece.buffer(0.5) for piece in pieces]).buffer(-0.5)


def subpaths(d: str) -> list[str]:
    return [part for part in re.split(r"(?=[Mm])", d) if part.strip()]


def polygons_of(element: ET.Element) -> list[Polygon]:
    """Every closed shape of every path under `element`, one per subpath."""
    found = []
    for path in element.iter(f"{NS}path"):
        for part in subpaths(path.get("d", "")):
            points = path_points(part)
            if len(points) >= 3:
                found.append(Polygon(points).buffer(0))
    return found


def polygon_of(element: ET.Element):
    return unary_union(polygons_of(element))


def merged(shape_group: ET.Element):
    """A region's fill, its pieces made one: a hair wider then narrower again,
    which closes the seams between them."""
    fill = first_path(shape_group)
    pieces = [
        Polygon(path_points(part)).buffer(0)
        for part in subpaths(fill.get("d", ""))
        if len(path_points(part)) >= 3
    ]
    return unary_union(pieces).buffer(0.5, join_style="mitre").buffer(-0.5, join_style="mitre")


def largest(shape) -> Polygon:
    if isinstance(shape, MultiPolygon):
        return max(shape.geoms, key=lambda polygon: polygon.area)
    return shape


def path_data(shape) -> str:
    """An SVG path for a (multi)polygon, holes included."""
    polygons = shape.geoms if isinstance(shape, MultiPolygon) else [shape]
    parts = []
    for polygon in polygons:
        for ring in [polygon.exterior, *polygon.interiors]:
            coords = list(ring.coords)[:-1]
            parts.append("M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in coords) + " Z")
    return " ".join(parts)


def redraw_region(shape_group: ET.Element, shape) -> None:
    fill = first_path(shape_group).get("fill", "#C6EA82")
    for child in list(shape_group):
        shape_group.remove(child)
    # An export may draw the region as one path, not a group of them: the
    # new paths need a group to go in, or they would not be drawn.
    if shape_group.tag == f"{NS}path":
        element_id = shape_group.get("id")
        shape_group.tag = f"{NS}g"
        shape_group.attrib.clear()
        shape_group.set("id", element_id)
    ET.SubElement(shape_group, f"{NS}path", {"d": path_data(shape), "fill": fill})
    ET.SubElement(
        shape_group,
        f"{NS}path",
        {
            "d": path_data(shape),
            "fill": "none",
            "stroke": "white",
            "stroke-width": str(REGION_BORDER_WIDTH),
            "stroke-linejoin": "round",
        },
    )


def parent_of(root: ET.Element, element: ET.Element) -> ET.Element:
    for parent in root.iter():
        if element in list(parent):
            return parent
    raise SystemExit(f"#{element.get('id')} has no parent")


def replace_art(illustration: ET.Element, art_path: Path) -> None:
    """Draws `art_path` in place of `illustration`'s own art: as large as
    fits its box, centred across it and standing on its bottom."""
    box = bbox_of(illustration)
    art = ET.parse(art_path).getroot()
    left, top, width, height = (float(n) for n in art.get("viewBox", "").split())
    scale = min(box["width"] / width, box["height"] / height)
    dx = box["x"] + (box["width"] - width * scale) / 2 - left * scale
    dy = box["y"] + box["height"] - height * scale - top * scale
    for child in list(illustration):
        illustration.remove(child)
    for number, path in enumerate(art.iter(f"{NS}path"), start=1):
        placed = copy.deepcopy(path)
        placed.set("id", f"{illustration.get('id')}-art-{number}")
        placed.set("d", moved_path(path.get("d", ""), dx, dy, scale))
        if placed.get("stroke-width"):
            placed.set("stroke-width", str(r2(float(placed.get("stroke-width")) * scale)))
        illustration.append(placed)


def moved_path(d: str, dx: float, dy: float, scale: float) -> str:
    """`d`, which has absolute M, L, C and Z commands only, scaled by `scale`
    and moved by (dx, dy)."""
    out: list[str] = []
    numbers: list[float] = []
    for token in TOKEN.findall(d):
        if token.isalpha():
            if token not in "MLCZ":
                raise SystemExit(f"art paths take absolute M, L, C and Z only, not {token}")
            out.append(token)
        else:
            numbers.append(float(token))
            if len(numbers) == 2:
                out.append(f"{r2(numbers[0] * scale + dx)} {r2(numbers[1] * scale + dy)}")
                numbers = []
    return " ".join(out)


def centred(box: dict[str, float], centre: tuple[float, float]) -> dict[str, float]:
    """`box` moved to be centred on `centre`."""
    return {
        **box,
        "x": r2(centre[0] - box["width"] / 2),
        "y": r2(centre[1] - box["height"] / 2),
    }


def moved(box: dict[str, float], shift: tuple[float, float]) -> dict[str, float]:
    return {**box, "x": r2(box["x"] + shift[0]), "y": r2(box["y"] + shift[1])}


def first_path(group: ET.Element) -> ET.Element:
    path = group if group.tag == f"{NS}path" else group.find(f".//{NS}path")
    if path is None:
        raise SystemExit(f"#{group.get('id')} has no path")
    return path


def interior_point(polygon: list[tuple[float, float]]) -> dict[str, float]:
    """The point inside `polygon` farthest from its edges, for its name.

    A region's box centre can fall outside a thin or curved region (the
    coast); this finds the roomiest spot on a grid instead.
    """
    xs = [x for x, _ in polygon]
    ys = [y for _, y in polygon]
    best, best_room = (sum(xs) / len(xs), sum(ys) / len(ys)), -1.0
    steps = 60
    for i in range(1, steps):
        for j in range(1, steps):
            point = (
                min(xs) + (max(xs) - min(xs)) * i / steps,
                min(ys) + (max(ys) - min(ys)) * j / steps,
            )
            if not inside(point, polygon):
                continue
            room = min(edge_distance(point, a, b) for a, b in edges(polygon))
            if room > best_room:
                best, best_room = point, room
    return {"x": r2(best[0]), "y": r2(best[1])}


def edges(polygon: list[tuple[float, float]]):
    return zip(polygon, polygon[1:] + polygon[:1], strict=True)


def edge_distance(point, a, b) -> float:
    (px, py), (ax, ay), (bx, by) = point, a, b
    dx, dy = bx - ax, by - ay
    length = dx * dx + dy * dy
    t = 0.0 if length == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length))
    return ((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2) ** 0.5


# The name pill: the export's height, and a width that grows with the name
# (label_width()), which the app draws as given (MontenegroMap.tsx).
LABEL_HEIGHT = 28.5
LABEL_FONT_SIZE = 15
CONTENT_PATH = WEB_ROOT.parent / "api" / "app" / "modules" / "content" / "data" / "content.json"

def place_names(kind: str = "locations") -> dict[str, str]:
    """Names from the content, which decide how much room each label needs."""
    content = json.loads(CONTENT_PATH.read_text())
    return {item["slug"]: item["name"] for item in content[kind]}


def label_width(name: str, scale: float) -> float:
    """The name pill's width: Fredoka SemiBold's capitals are about 0.68em
    wide, with room around them, so long Montenegrin names never spill out."""
    return (len(name) * LABEL_FONT_SIZE * 0.68 + 26) * scale


# How far down its name pill a building's foot goes, as a share of the
# pill's height: the name covers the grass many buildings stand on, which
# would otherwise blend into the land and leave the building floating over
# its name, and not much more of the building.
NAME_OVER_BUILDING = 0.4
# A closed place's lock (or another state's badge) sits centred under its
# name, on the pill's lower edge: its radius as a share of the pill's height,
# and how far its centre sits below that edge, as a share of its radius, so
# it covers the pill's lower rim but not the name's letters.
BADGE_SIZE = 0.62
BADGE_DOWN = 0.55


@dataclass(frozen=True)
class RegionRoom:
    """What one region's places are laid out in, zoomed in: the names' and
    buildings' scale, in the map's units at its zoom."""

    scale: float


def layout_places(
    arts: dict[str, dict[str, float]],
    dots: dict[str, tuple[float, float]],
    names: dict[str, str],
    room: RegionRoom,
) -> dict[str, dict]:
    """One region's places, zoomed in, every one laid out alike (#409): its
    name pill centred on the town's very spot, its building standing on the
    name, its foot a little way behind it (NAME_OVER_BUILDING), and its badge
    (a closed place's lock) centred under the name, on the pill's lower edge.
    Nothing moves to make room: each place is where the town is."""
    placed: dict[str, dict] = {}
    for location, (x, y) in dots.items():
        art = arts[location]
        drawn = location not in HIDDEN_ART
        width, height = (art["width"], art["height"]) if drawn else (0, 0)
        label_height = LABEL_HEIGHT * room.scale
        pill_width = label_width(names.get(location, location), room.scale)
        foot = y - label_height / 2 + label_height * NAME_OVER_BUILDING
        building = {
            "x": r2(x - width / 2),
            "y": r2(foot - height),
            "width": r2(width),
            "height": r2(height),
        }
        label = {
            "cx": r2(x),
            "cy": r2(y),
            "width": r2(pill_width),
            "height": r2(label_height),
            "fontSize": r2(LABEL_FONT_SIZE * room.scale),
        }
        badge_r = label_height * BADGE_SIZE
        marker = {
            "cx": label["cx"],
            "cy": r2(y + label_height / 2 + badge_r * BADGE_DOWN),
            "r": r2(badge_r),
        }
        boxes = [label_box_of(label), circle_box(marker)]
        placed[location] = {
            "art": building if drawn else label_box_of(label),
            "marker": marker,
            "label": label,
            # The building, its name and its badge together.
            "card": union([building, *boxes] if drawn else boxes),
        }
    return placed


def write_close_up(
    location: str,
    illustration: ET.Element,
    foot: tuple[float, float],
    room: RegionRoom,
) -> dict[str, float]:
    """Writes the place's close-up art (place-<id>.svg), what its level card
    and its sticker show over the map: its building alone, at its zoomed-in
    size, its foot on `foot`. Returns where it stands."""
    alone = copy.deepcopy(illustration)
    drawn = bbox_of(alone)
    scale = building_scale(alone, room.scale)
    width, height = drawn["width"] * scale, drawn["height"] * scale
    shrink(
        alone,
        scale,
        (
            foot[0] - (drawn["x"] + drawn["width"] / 2),
            foot[1] - height / 2 - (drawn["y"] + drawn["height"] / 2),
        ),
    )
    write_svg(MAPS_DIR / "places" / f"{location}.svg", wrap(alone))
    return {
        "x": r2(foot[0] - width / 2),
        "y": r2(foot[1] - height),
        "width": r2(width),
        "height": r2(height),
    }


def label_box_of(label: dict[str, float]) -> dict[str, float]:
    return {
        "x": label["cx"] - label["width"] / 2,
        "y": label["cy"] - label["height"] / 2,
        "width": label["width"],
        "height": label["height"],
    }


def circle_box(marker: dict[str, float]) -> dict[str, float]:
    r = marker["r"]
    return {"x": marker["cx"] - r, "y": marker["cy"] - r, "width": 2 * r, "height": 2 * r}



def inside(point: tuple[float, float], polygon: list[tuple[float, float]]) -> bool:
    x, y = point
    result = False
    for (x1, y1), (x2, y2) in zip(polygon, polygon[1:] + polygon[:1], strict=True):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            result = not result
    return result


def union(boxes: list[dict[str, float]]) -> dict[str, float]:
    left = min(b["x"] for b in boxes)
    top = min(b["y"] for b in boxes)
    right = max(b["x"] + b["width"] for b in boxes)
    bottom = max(b["y"] + b["height"] for b in boxes)
    return {"x": r2(left), "y": r2(top), "width": r2(right - left), "height": r2(bottom - top)}


def r2(value: float) -> float:
    return round(value, 2)


def find(root: ET.Element, element_id: str) -> ET.Element:
    found = root.find(f".//*[@id='{element_id}']")
    if found is None:
        raise SystemExit(f"The export has no #{element_id}")
    return found


def remove_ids(root: ET.Element, ids: set[str]) -> None:
    for parent in list(root.iter()):
        for child in list(parent):
            if child.get("id") in ids:
                parent.remove(child)


def new_svg(box: tuple[float, float, float, float] = VIEW_BOX) -> ET.Element:
    x, y, w, h = box
    return ET.Element(f"{NS}svg", {"viewBox": f"{x} {y} {w} {h}", "fill": "none"})


def wrap(element: ET.Element) -> ET.Element:
    svg = new_svg()
    svg.append(copy.deepcopy(element))
    return svg


def write_svg(path: Path, svg: ET.Element) -> None:
    # Drop shadows only sat on the markers, which the app draws; any filter
    # left would point at a <defs> the art no longer has.
    for el in svg.iter():
        el.attrib.pop("filter", None)
    path.parent.mkdir(parents=True, exist_ok=True)
    ET.ElementTree(svg).write(path, encoding="unicode", xml_declaration=False)
    print(f"wrote {path.relative_to(WEB_ROOT)} ({path.stat().st_size // 1024} KB)")


def child_rect(group: ET.Element) -> ET.Element:
    rect = group.find(f".//{NS}rect")
    if rect is None:
        raise SystemExit(f"#{group.get('id')} has no rect")
    return rect


def rect_of(element: ET.Element) -> dict[str, float]:
    if element.tag == f"{NS}rect":
        return {
            "x": num(element.get("x", "0")),
            "y": num(element.get("y", "0")),
            "width": num(element.get("width")),
            "height": num(element.get("height")),
        }
    return bbox_of(element)


def bbox_of(element: ET.Element) -> dict[str, float]:
    """The box around every point of every path and rect under `element`.

    Curve control points count too, so a curved edge may make the box a
    little larger than the shape: good enough for placing and zooming.
    """
    xs: list[float] = []
    ys: list[float] = []
    for el in element.iter():
        if el.tag == f"{NS}path":
            for x, y in path_points(el.get("d", "")):
                xs.append(x)
                ys.append(y)
        elif el.tag == f"{NS}rect":
            r = rect_of(el)
            xs += [r["x"], r["x"] + r["width"]]
            ys += [r["y"], r["y"] + r["height"]]
    if not xs:
        raise SystemExit(f"#{element.get('id')} has no geometry")
    return {
        "x": round(min(xs), 2),
        "y": round(min(ys), 2),
        "width": round(max(xs) - min(xs), 2),
        "height": round(max(ys) - min(ys), 2),
    }


TOKEN = re.compile(r"[MLHVCSQTAZmlhvcsqtaz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?")
ARG_COUNTS = {"M": 2, "L": 2, "T": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "A": 7, "Z": 0}


def path_points(d: str) -> list[tuple[float, float]]:
    points: list[tuple[float, float]] = []
    x = y = start_x = start_y = 0.0
    command = "M"
    tokens = TOKEN.findall(d)
    i = 0
    while i < len(tokens):
        if tokens[i].isalpha():
            command = tokens[i]
            i += 1
            if command in "Zz":
                x, y = start_x, start_y
                continue
        upper = command.upper()
        count = ARG_COUNTS[upper]
        args = [float(t) for t in tokens[i : i + count]]
        i += count
        relative = command.islower()
        if upper == "H":
            x = args[0] + (x if relative else 0)
        elif upper == "V":
            y = args[0] + (y if relative else 0)
        elif upper == "A":
            x, y = args[5] + (x if relative else 0), args[6] + (y if relative else 0)
        else:
            pairs = list(zip(args[0::2], args[1::2], strict=True))
            for px, py in pairs[:-1]:
                points.append((px + (x if relative else 0), py + (y if relative else 0)))
            last_x, last_y = pairs[-1]
            x, y = last_x + (x if relative else 0), last_y + (y if relative else 0)
        points.append((x, y))
        if upper == "M":
            start_x, start_y = x, y
            # Coordinates after a moveto are lineto.
            command = "l" if relative else "L"
    return points


def num(value: str | None) -> float:
    return round(float(value or 0), 2)


def write_geometry(geometry: dict) -> None:
    body = json.dumps(geometry, indent=2, ensure_ascii=False)
    GEOMETRY_PATH.write_text(
        "// Generated by scripts/build_map.py from the Figma map export. Do not\n"
        "// edit: export the map again and rerun the script.\n"
        "//\n"
        "// Positions in the map's viewBox, for what the app draws over the art.\n"
        f"export const MAP_GEOMETRY = {body} as const;\n"
    )
    print(f"wrote {GEOMETRY_PATH.relative_to(WEB_ROOT)}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(Path(sys.argv[1]))
