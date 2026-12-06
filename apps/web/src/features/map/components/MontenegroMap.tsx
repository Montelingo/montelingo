"use client";

import { useTranslations } from "next-intl";
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";

import { Word } from "@/components/ui/Word";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";
import { useNavigate } from "@/lib/use-navigate";

import { useEarlFlight } from "../hooks/use-earl-flight";
import { CONTENT_LANG } from "../model/content";
import { MAP_GEOMETRY } from "../model/map-geometry";
import {
  BASE_MARKER_RADIUS,
  MARKER_ARC,
  NEXT_DOT_RING,
  NEXT_MARKER_RING,
  PLACE_DOT,
  regionLabel,
} from "../model/map-marks";
import { isOpenState, type MapElementState } from "../model/map-state";
import {
  currentRegion,
  isFogged,
  levelCardHref,
  markerBox,
  type MapPlace,
  type MapRegion,
  mapViewBox,
} from "../model/map-view";
import { EarlOnMap } from "./Earl";
import { openLevelCard } from "./level-card-navigation";
import { MapBaseImage } from "./MapBaseImage";
import { useHideMessage } from "./use-hide-message";

// The designers' palette for the map.
const INK = "#2B2D42";
const YELLOW = "#FFC93C";
const CORAL = "#FF8A7A";
// The neighbours' names, on the muted land around Montenegro.
const NEIGHBOUR = "#F3F6FB";
const FOCUS = "#4F46E5";

type Geometry = typeof MAP_GEOMETRY;
type RegionId = keyof Geometry["regions"];
type LocationId = keyof Geometry["locations"];
type LocationGeometry = Geometry["locations"][LocationId];
type RegionGeometry = Geometry["regions"][RegionId];

function regionGeometry(id: string): RegionGeometry | undefined {
  return MAP_GEOMETRY.regions[id as RegionId];
}

function locationGeometry(id: string): LocationGeometry | undefined {
  return MAP_GEOMETRY.locations[id as LocationId];
}

type MontenegroMapProps = {
  regions: readonly MapRegion[];
  places: readonly MapPlace[];
  /** Zooms to this region; `null` shows the whole country. */
  focusRegionId?: string | null;
};

// The illustrated map from the designers' Figma export, at two levels. The
// whole country shows each region's name on the region and a dot for each
// of its towns, and the current region's buildings (#405); a tap on a region
// zooms to it (its own page), which shows its buildings, and each town's
// marker and name. A locked region shows no towns,
// only its fog and its name. The art is cached images; what changes with
// state or language is drawn here over it, in Montenegrin. A closed region or
// town stays focusable and answers a tap by saying why it will not open.
// It fills its frame (MapScreen's), fitting the country or the region in it
// whole, and lets the rest of the art spill past the frame to the screen's
// edges, so nothing scrolls on a screen of any shape.
export function MontenegroMap({
  regions,
  places,
  focusRegionId = null,
}: MontenegroMapProps) {
  const t = useTranslations("map");
  const navigate = useNavigate();
  const [message, setMessage] = useState<{
    text: ReactNode;
    key: number;
  } | null>(null);
  const view = mapViewBox(focusRegionId);
  const mapAspectStyle: CSSProperties & { "--map-aspect": number } = {
    "--map-aspect": view.width / view.height,
  };
  const [, , fullWidth, fullHeight] = MAP_GEOMETRY.viewBox;
  const focusRegion = regions.find(({ id }) => id === focusRegionId) ?? null;
  // The region drawn with its buildings and decorations: the zoomed one, or
  // on the whole map the current one, as the side panel names it (#405),
  // unless it is under fog. Its towns stay dots there: their names would be
  // too small to read.
  const wholeMapRegion = currentRegion(regions, places, null);
  const artRegion =
    focusRegion ??
    (wholeMapRegion !== null && !isFogged(wholeMapRegion.state)
      ? wholeMapRegion
      : null);
  const openRegionIds = new Set(
    regions.filter(({ state }) => !isFogged(state)).map(({ id }) => id),
  );
  // Why a locked place or region does not open (#373). Montenegrin puts the
  // name in the accusative, an ICU select on the content id in me.json. A
  // place's name is Montenegrin content (<Word>); a region's is in the
  // interface language (ADR 0011).
  function lockedMessage(
    locked: { id: string; name: string },
    isPlace: boolean,
  ): ReactNode {
    return t.rich("lockedRoad", {
      id: locked.id,
      name: locked.name,
      word: (text) => (isPlace ? <Word>{text}</Word> : text),
    });
  }
  function say(text: ReactNode) {
    setMessage((previous) => ({ text, key: (previous?.key ?? 0) + 1 }));
  }
  // The message hides itself after a while, or on a tap elsewhere. A tap on
  // another closed region or place (a disabled link) says its own instead.
  const svgRef = useRef<SVGSVGElement>(null);
  useHideMessage({
    isShown: message !== null,
    restartKey: message?.key,
    onHide: () => setMessage(null),
    ownsTap: (target) =>
      (svgRef.current?.contains(target) ?? false) &&
      target.closest('[aria-disabled="true"]') !== null,
  });

  function activate(open: () => void, isOpen: boolean, closedText: ReactNode) {
    if (isOpen) {
      open();
    } else {
      say(closedText);
    }
  }

  // The other regions, as on the whole map: names and dots, to go to. Zoomed
  // in, their names shrink by the zoom, so they keep their size on screen.
  const overviewRegions = regions.filter(({ id }) => id !== focusRegionId);
  const nameScale =
    focusRegionId === null ? 1 : (regionGeometry(focusRegionId)?.scale ?? 1);
  // Earl, the guide eagle, beside the next place, over everything else: he
  // flies there from a place the child has just completed.
  const earl = useEarlFlight(regions, places, focusRegionId);

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
        aria-label={
          focusRegion === null
            ? t("label")
            : t("labelRegion", { region: focusRegion.name })
        }
        role="group"
        // From 1024px wide the frame spans the screen, under the side panel
        // (MapScreen). The box is then as wide as the map drawn in it (the
        // frame's height times the view's aspect, or less when the room left
        // of the panel is narrower), centred on the screen, or moved left as
        // far as it needs to stay clear of the panel.
        style={mapAspectStyle}
        className={cn(
          fredoka.className,
          "absolute inset-0 size-full overflow-visible",
          "lg:[--map-width:min(100cqw_-_var(--map-panel-room),100cqh_*_var(--map-aspect))]",
          "lg:right-auto lg:w-[--map-width]",
          "lg:left-[min(50cqw_-_var(--map-width)_/_2,100cqw_-_var(--map-panel-room)_-_var(--map-width))]",
        )}
      >
        <MapBaseImage />
        {regions
          .filter(({ state }) => isFogged(state))
          .map(({ id }) => (
            <image
              key={id}
              href={`/maps/fog-${id}.svg`}
              width={fullWidth}
              height={fullHeight}
            />
          ))}
        {artRegion !== null ? (
          <>
            <image
              href={`/maps/decorations-${artRegion.id}.svg`}
              width={fullWidth}
              height={fullHeight}
            />
            <image
              href={`/maps/places-${artRegion.id}.svg`}
              width={fullWidth}
              height={fullHeight}
            />
          </>
        ) : null}
        <MapWords />
        {places
          .filter(
            ({ regionId }) =>
              regionId !== focusRegionId && openRegionIds.has(regionId),
          )
          .map((place) => (
            <PlaceDot key={place.id} place={place} />
          ))}
        {overviewRegions.map((region) => {
          const geometry = regionGeometry(region.id);
          return geometry === undefined ? null : (
            <RegionArea
              key={region.id}
              region={region}
              geometry={geometry}
              scale={nameScale}
              onActivate={() =>
                activate(
                  () => navigate.push(region.href),
                  isOpenState(region.state),
                  lockedMessage(region, false),
                )
              }
            />
          );
        })}
        {focusRegion !== null ? (
          // The zoomed region's places, together, after the regions.
          <g role="group" aria-label={t("places")}>
            {places
              .filter(({ regionId }) => regionId === focusRegionId)
              .map((place) => {
                const geometry = locationGeometry(place.id);
                return geometry === undefined ? null : (
                  <Place
                    key={place.id}
                    place={place}
                    geometry={geometry}
                    onActivate={() =>
                      activate(
                        () => openLevelCard(levelCardHref(place), navigate),
                        isOpenState(place.state),
                        lockedMessage(place, true),
                      )
                    }
                  />
                );
              })}
          </g>
        ) : null}
        {earl !== null ? <EarlOnMap earl={earl} /> : null}
      </svg>
      {/* Always mounted, so screen readers are already watching it. Each tap
          inserts a new node, which announces a repeated message again. It
          hides itself after a while, and on a tap elsewhere. */}
      <p
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-44 z-30 flex justify-center px-gutter lg:bottom-32"
      >
        {message !== null ? (
          <span
            key={message.key}
            className="rounded-badge border-2 border-ink bg-surface px-4 py-2 text-lg text-ink shadow-sm"
          >
            {message.text}
          </span>
        ) : null}
      </p>
    </>
  );
}

// The map's own words, which the export had in English: decoration only.
function MapWords() {
  const t = useTranslations("map.neighbours");
  const { neighbours, compassLetter } = MAP_GEOMETRY;
  return (
    <g aria-hidden="true">
      {Object.entries(neighbours).map(([id, box]) => (
        <text
          key={id}
          x={box.x + box.width / 2}
          y={box.y + box.height}
          textAnchor="middle"
          fontSize={box.height + 4}
          fill={NEIGHBOUR}
        >
          {t(id as keyof typeof neighbours)}
        </text>
      ))}
      <text
        x={compassLetter.x + compassLetter.width / 2}
        y={compassLetter.y + compassLetter.height}
        textAnchor="middle"
        fontSize={compassLetter.height + 5}
        fill={INK}
      >
        S
      </text>
    </g>
  );
}

type RegionAreaProps = {
  region: MapRegion;
  geometry: RegionGeometry;
  /** How much smaller than on the whole map to draw the name. */
  scale: number;
  onActivate: () => void;
};

// A region on the whole map: its outline is what a tap hits, and its name
// (with a lock while it is locked) sits on it.
function RegionArea({ region, geometry, scale, onActivate }: RegionAreaProps) {
  const t = useTranslations("map.states");
  const { outline, name } = geometry;
  const { lines, fontSize, lineHeight, firstBaseline, halo, lock } =
    regionLabel(region, name, scale);

  return (
    <MapLink
      href={region.href}
      isOpen={isOpenState(region.state)}
      label={`${region.name}, ${t(region.state)}`}
      onActivate={onActivate}
      focusRing={<path d={outline} />}
    >
      <path d={outline} fill="transparent" />
      <g aria-hidden="true" className="pointer-events-none">
        {lock !== null ? (
          <g
            transform={`translate(${lock.x} ${lock.y}) scale(${lock.size / 24})`}
          >
            <circle r={15} fill="white" stroke={INK} strokeWidth={2.5} />
            <LockGlyph />
          </g>
        ) : null}
        <text
          textAnchor="middle"
          fontSize={fontSize}
          fill={INK}
          stroke="white"
          strokeWidth={halo}
          strokeLinejoin="round"
          paintOrder="stroke"
        >
          {lines.map((line, index) => (
            <tspan
              key={index}
              x={name.x}
              y={firstBaseline + index * lineHeight}
            >
              {line}
            </tspan>
          ))}
        </text>
      </g>
    </MapLink>
  );
}

// A town on the whole map: a dot where its building is. Filled while it can
// be opened, hollow while it cannot, and ringed when it is the next place.
// The region around it is what a tap hits.
function PlaceDot({ place }: { place: MapPlace }) {
  const dot = locationGeometry(place.id)?.dot;
  if (dot === undefined) {
    return null;
  }
  return (
    // `data-place` is for the E2E tests (#363): the dot has no role.
    <g data-place={place.id} aria-hidden="true" className="pointer-events-none">
      {place.isNext ? (
        <circle
          cx={dot.cx}
          cy={dot.cy}
          r={NEXT_DOT_RING.r}
          fill="none"
          stroke={YELLOW}
          strokeWidth={NEXT_DOT_RING.strokeWidth}
          className="motion-safe:animate-pulse"
        />
      ) : null}
      <circle
        cx={dot.cx}
        cy={dot.cy}
        r={PLACE_DOT.r}
        fill={isOpenState(place.state) ? YELLOW : "white"}
        stroke={INK}
        strokeWidth={PLACE_DOT.strokeWidth}
      />
    </g>
  );
}

// The size the export draws a name pill and a marker at; zoomed in, the
// build script makes both smaller in the map's units.
const BASE_LABEL_HEIGHT = 28.5;

// The states a place shows no marker in: open and finished (#409). Their
// accessible names still tell them apart.
const UNMARKED_STATES: ReadonlySet<MapElementState> = new Set([
  "available",
  "completed",
]);

type PlaceProps = {
  place: MapPlace;
  geometry: LocationGeometry;
  onActivate: () => void;
};

// A town in a zoomed-in region: its marker on the town's very spot, its name
// just above (over the marker's top), and its building (in the art) behind
// the name. An open or finished place has no marker, only its building and
// name (#409): the region's map is crowded, and a disc on every town hid the
// art. The lock still marks a closed one.
function Place({ place, geometry, onActivate }: PlaceProps) {
  const t = useTranslations("map");
  const { marker, label, card } = geometry;
  const scale = label.height / BASE_LABEL_HEIGHT;
  const isOpen = isOpenState(place.state);
  const hasMarker = !UNMARKED_STATES.has(place.state);
  const name = place.name.toLocaleUpperCase(CONTENT_LANG);
  // A tap hits what is drawn for the place: its building and name (which
  // can sit to one side, clear of a neighbour), and its marker below them.
  // Two boxes, not one around both, so neighbours never share a spot. With
  // no marker, the name and building are all there is to tap.
  const hitBoxes = hasMarker ? [card, markerBox(marker)] : [card];
  const accessibleName = [
    place.name,
    t(`states.${place.state}`),
    place.isNext ? t("nextPlace") : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <MapLink
      href={levelCardHref(place)}
      isOpen={isOpen}
      label={accessibleName}
      onActivate={onActivate}
      focusRing={hitBoxes.map((box, index) => (
        <rect
          key={index}
          x={box.x - 4 * scale}
          y={box.y - 4 * scale}
          width={box.width + 8 * scale}
          height={box.height + 8 * scale}
          rx={12 * scale}
        />
      ))}
    >
      <g aria-hidden="true">
        {hasMarker ? (
          <g
            transform={`translate(${marker.cx} ${marker.cy}) scale(${marker.r / BASE_MARKER_RADIUS})`}
          >
            <Marker
              state={place.state}
              order={place.order}
              isNext={place.isNext}
            />
          </g>
        ) : null}
        <rect
          x={label.cx - label.width / 2}
          y={label.cy - label.height / 2}
          width={label.width}
          height={label.height}
          rx={label.height / 2}
          fill="white"
          stroke={INK}
          strokeWidth={2.5 * scale}
        />
        <text
          lang={CONTENT_LANG}
          x={label.cx}
          y={label.cy + label.fontSize * 0.36}
          textAnchor="middle"
          fontSize={label.fontSize}
          fill={INK}
        >
          {name}
        </text>
      </g>
      {hitBoxes.map((box, index) => (
        <rect
          key={index}
          x={box.x}
          y={box.y}
          width={box.width}
          height={box.height}
          rx={12 * scale}
          fill="transparent"
        />
      ))}
    </MapLink>
  );
}

type MarkerProps = {
  state: MapElementState;
  order: number;
  isNext: boolean;
};

// One place's badge, per the handoff's location states, drawn around the
// origin at the export's size, for the states that have one: open and
// finished places have none (UNMARKED_STATES, #409). Every state has its own
// shape or symbol, never colour alone.
function Marker({ state, order, isNext }: MarkerProps) {
  const r = BASE_MARKER_RADIUS;
  const arc = r + MARKER_ARC.gap;
  const disc = {
    error: CORAL,
    active: YELLOW,
  }[state as string];
  return (
    <g>
      {isNext ? (
        <circle
          r={r + NEXT_MARKER_RING.gap}
          fill="none"
          stroke={YELLOW}
          strokeWidth={NEXT_MARKER_RING.strokeWidth}
          className="motion-safe:animate-pulse"
        />
      ) : null}
      <circle
        r={r - 1.2}
        fill={disc ?? "white"}
        stroke={INK}
        strokeWidth={state === "active" ? 4 : 2.4}
        strokeDasharray={state === "loading" ? "6 5" : undefined}
      />
      {state === "in-progress" ? (
        <path
          d={`M 0 ${-arc} A ${arc} ${arc} 0 0 1 ${arc} 0`}
          fill="none"
          stroke={YELLOW}
          strokeWidth={MARKER_ARC.strokeWidth}
          strokeLinecap="round"
        />
      ) : null}
      <MarkerSymbol state={state} order={order} />
    </g>
  );
}

function LockGlyph() {
  return (
    <g fill={INK}>
      <path
        d="M -6 -2 v -4 a 6 6 0 0 1 12 0 v 4"
        fill="none"
        stroke={INK}
        strokeWidth={3}
      />
      <rect x={-9} y={-3} width={18} height={14} rx={3} />
    </g>
  );
}

function MarkerSymbol({
  state,
  order,
}: {
  state: MapElementState;
  order: number;
}) {
  switch (state) {
    case "locked":
      return <LockGlyph />;
    case "loading":
      return (
        <g fill={INK}>
          {[-9, 0, 9].map((dx, index) => (
            <circle
              key={dx}
              cx={dx}
              r={3}
              className="motion-safe:animate-pulse"
              style={{ animationDelay: `${index * 300}ms` }}
            />
          ))}
        </g>
      );
    case "error":
      return (
        <g fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round">
          <path d="M 8 0 a 8 8 0 1 1 -2.3 -5.7" />
          <path d="M 6 -10 v 5 h -5" />
        </g>
      );
    default:
      return (
        <text y={8} textAnchor="middle" fontSize={22} fill={INK}>
          {order}
        </text>
      );
  }
}

type MapLinkProps = {
  href: string;
  isOpen: boolean;
  label: string;
  onActivate: () => void;
  /** The shapes the focus ring outlines. */
  focusRing: ReactNode;
  children: ReactNode;
};

// An SVG link: a real one while open (so a new tab and the address work), and
// a focusable, disabled one while closed. Clicks go through the router, so
// opening a place does not reload the page.
function MapLink({
  href,
  isOpen,
  label,
  onActivate,
  focusRing,
  children,
}: MapLinkProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    onActivate();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLAnchorElement>) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      onActivate();
    }
  }

  return (
    <a
      href={isOpen ? href : undefined}
      // Only a closed place, which has no href, needs the role spelled out.
      role={isOpen ? undefined : "link"}
      tabIndex={0}
      aria-label={label}
      aria-disabled={isOpen ? undefined : true}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className="group cursor-pointer outline-none"
    >
      {children}
      <g
        fill="none"
        stroke={FOCUS}
        strokeWidth={5}
        className="hidden group-focus-visible:block"
        aria-hidden="true"
      >
        {focusRing}
      </g>
    </a>
  );
}
