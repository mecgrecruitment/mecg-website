"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";

export type ClientProjectProfile = {
  readonly name: string;
  readonly logo: string;
  readonly industry: string;
  readonly description: string;
  readonly website: string;
  readonly websiteLabel?: string;
  /** One line on what MECG did. Add it only after the client and the board approve it for the public site. */
  readonly work?: string;
};

type Place = readonly [row: number, column: number, rows: number, columns: number];
type Tile = {
  /** Taken from the client's own logo, either its background or a pale tint of its colour. */
  readonly colour: string;
  /** mark: blended onto the tile. fill: the file's own background runs to the edges. round: the trimmed copy is already cut to its circle. */
  readonly fit: "mark" | "fill" | "round";
  readonly light?: boolean;
  /** Where it sits on the six-column grid, and on the three-column grid that phones and tablets use. */
  readonly wide: Place;
  readonly narrow: Place;
};

// Keyed by logo file name and listed in reading order, which is also the keyboard order.
const TILES: Readonly<Record<string, Tile>> = {
  "general-motors": { colour: "#e3effd", fit: "mark", wide: [1, 1, 2, 2], narrow: [1, 1, 2, 2] },
  "legendary-sports-xperiences": { colour: "#000000", fit: "fill", light: true, wide: [1, 3, 1, 2], narrow: [3, 1, 1, 2] },
  "lynkr": { colour: "#ff98c3", fit: "fill", wide: [1, 5, 1, 1], narrow: [3, 3, 1, 1] },
  "michigan-creamery": { colour: "#d3f0ec", fit: "mark", wide: [1, 6, 2, 1], narrow: [1, 3, 2, 1] },
  "glo-skin-spa": { colour: "#14284c", fit: "fill", light: true, wide: [2, 3, 1, 1], narrow: [4, 1, 1, 1] },
  "here-here-market": { colour: "#e8a51d", fit: "round", wide: [2, 4, 1, 1], narrow: [4, 2, 1, 1] },
  "fired-and-fused": { colour: "#ffe6c8", fit: "mark", wide: [2, 5, 1, 1], narrow: [4, 3, 1, 1] },
  "red-hawk-golf-club": { colour: "#bf1e24", fit: "round", light: true, wide: [3, 1, 1, 1], narrow: [5, 1, 1, 1] },
  "gypsy-spirits": { colour: "#f3e9dc", fit: "mark", wide: [3, 2, 1, 2], narrow: [5, 2, 1, 2] },
  "koops-automation": { colour: "#d9e9ef", fit: "mark", wide: [3, 4, 1, 1], narrow: [6, 1, 1, 1] },
  "the-probate-pro": { colour: "#dce8f8", fit: "mark", wide: [3, 5, 1, 2], narrow: [6, 2, 1, 2] },
  "dani-plan": { colour: "#e6f2d3", fit: "mark", wide: [4, 1, 1, 2], narrow: [7, 1, 1, 2] },
  "frankel-jewish-academy": { colour: "#f9dfea", fit: "mark", wide: [4, 3, 1, 1], narrow: [7, 3, 1, 1] },
  "the-store-house": { colour: "#e2f3d6", fit: "mark", wide: [4, 4, 1, 2], narrow: [8, 1, 1, 2] },
  "homeschool-connections": { colour: "#fdf0c4", fit: "mark", wide: [4, 6, 1, 1], narrow: [8, 3, 1, 1] },
};
const ORDER = Object.keys(TILES);
/** Logos with a white margin have a trimmed copy for the tiles. */
const TRIMMED = new Set(ORDER.filter(key => TILES[key].fit !== "fill" && key !== "general-motors"));

const keyOf = (logo: string) => logo.split("/").pop()!.replace(/\.\w+$/, "");

/** Known clients in quilt order. A client with no entry yet gets a plain tile in the rows after them. */
function layOut(projects: readonly ClientProjectProfile[]) {
  const known = projects.filter(project => TILES[keyOf(project.logo)]).sort((a, b) => ORDER.indexOf(keyOf(a.logo)) - ORDER.indexOf(keyOf(b.logo)));
  const added = projects.filter(project => !TILES[keyOf(project.logo)]);
  return [
    ...known.map(project => ({ project, tile: TILES[keyOf(project.logo)] })),
    ...added.map((project, index): { project: ClientProjectProfile; tile: Tile } => ({ project, tile: {
      colour: "#ffffff", fit: "mark",
      wide: [5 + Math.floor(index / 6), 1 + (index % 6), 1, 1],
      narrow: [9 + Math.floor(index / 3), 1 + (index % 3), 1, 1],
    } })),
  ];
}

/**
 * Track lists for the quilt. The open tile's rows and columns take the space and the rest give it up, so its neighbours
 * are pushed aside instead of covered. The sizes behind each name are in rush.css, one set per breakpoint.
 */
function tracks(open: Place | undefined, rows: number, columns: number) {
  const list = (count: number, start: number, span: number, axis: "row" | "column") =>
    Array.from({ length: count }, (_, index) => {
      if (!open) return `var(--${axis})`;
      return index + 1 >= start && index + 1 < start + span ? `var(--${axis}-open-${span})` : `var(--${axis}-rest)`;
    }).join(" ");
  return { rows: list(rows, open?.[0] ?? 0, open?.[2] ?? 0, "row"), columns: list(columns, open?.[1] ?? 0, open?.[3] ?? 0, "column") };
}

const place = ([row, column, rows, columns]: Place) => `${row} / ${column} / span ${rows} / span ${columns}`;
const lastRow = (places: readonly Place[]) => Math.max(...places.map(([row, , rows]) => row + rows - 1));

function Logo({ project }: { project: ClientProjectProfile }) {
  const key = keyOf(project.logo);
  return (
    <span className="client-tile-logo">
      <Image src={TRIMMED.has(key) ? `/images/clients/tiles/${key}.png` : project.logo} alt="" fill sizes="(max-width: 960px) 60vw, 420px" />
    </span>
  );
}

export default function ClientProjectGrid({ projects }: { readonly projects: readonly ClientProjectProfile[] }) {
  const [selectedName, setSelectedName] = useState("");
  const profileRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const quiltRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selectedName) return;
    profileRef.current?.focus({ preventScroll: true });
    // Once the neighbours have moved, bring the open tile into view if it ended up off screen.
    const settled = window.setTimeout(() => profileRef.current?.scrollIntoView({ block: "nearest" }), 480);
    return () => window.clearTimeout(settled);
  }, [selectedName]);
  // A press outside the quilt puts the tile back. A press on another tile switches to it.
  // This waits for the finger to lift, because a swipe that scrolls the page cancels instead and leaves the tile open.
  useEffect(() => {
    if (!selectedName) return;
    const onPress = (event: PointerEvent) => {
      if (!quiltRef.current?.contains(event.target as Node)) setSelectedName("");
    };
    document.addEventListener("pointerup", onPress);
    return () => document.removeEventListener("pointerup", onPress);
  }, [selectedName]);
  function closeProfile() {
    setSelectedName("");
    triggerRef.current?.focus();
  }

  if (!projects.length) return null;

  const tiles = layOut(projects);
  const open = tiles.find(({ project }) => project.name === selectedName)?.tile;
  const wide = tracks(open?.wide, lastRow(tiles.map(({ tile }) => tile.wide)), 6);
  const narrow = tracks(open?.narrow, lastRow(tiles.map(({ tile }) => tile.narrow)), 3);

  return (
    <div>
      <div
        ref={quiltRef}
        className="client-quilt"
        style={{ "--wide-rows": wide.rows, "--wide-columns": wide.columns, "--narrow-rows": narrow.rows, "--narrow-columns": narrow.columns } as CSSProperties}
      >
        {tiles.map(({ project, tile }) => {
          const key = keyOf(project.logo);
          const selected = project.name === selectedName;
          const spot = { "--tile": tile.colour, "--wide": place(tile.wide), "--narrow": place(tile.narrow) } as CSSProperties;
          return (
            <Fragment key={project.name}>
              <button
                type="button"
                className="client-tile"
                data-client={key}
                data-fit={tile.fit}
                data-light={tile.light ? "" : undefined}
                aria-controls={selected ? "selected-client-profile" : undefined}
                aria-pressed={selected}
                aria-expanded={selected}
                aria-label={`View information about ${project.name}`}
                onClick={event => { triggerRef.current = event.currentTarget; setSelectedName(selected ? "" : project.name); }}
                tabIndex={selected ? -1 : undefined}
                style={spot}
              >
                <Logo project={project} />
                <span className="client-tile-name">{project.name}</span>
              </button>
              {selected ? (
                <article
                  id="selected-client-profile"
                  ref={profileRef}
                  tabIndex={-1}
                  aria-labelledby="selected-client-title"
                  onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeProfile(); } }}
                  className="client-profile"
                  data-client={key}
                  data-fit={tile.fit}
                  data-light={tile.light ? "" : undefined}
                  style={spot}
                >
                  <button type="button" onClick={closeProfile} className="client-profile-close" aria-label="Close organization details"><span aria-hidden="true">×</span></button>
                  <div className="client-profile-body">
                  <Logo project={project} />
                  <div className="client-profile-copy">
                    <h3 id="selected-client-title" className={project.work ? undefined : "rush-display"}>{project.name}</h3>
                    {project.work ? <p className="client-profile-work rush-display">{project.work}</p> : null}
                    <p className="client-profile-industry">{project.industry}</p>
                    {project.work ? null : <p>{project.description}</p>}
                    <a href={project.website} target="_blank" rel="noreferrer" aria-label={`${project.websiteLabel ?? `Visit ${project.name}`} in a new tab`}>
                      {project.websiteLabel ?? "Visit website"} <span aria-hidden="true">↗</span>
                    </a>
                  </div>
                  </div>
                </article>
              ) : null}
            </Fragment>
          );
        })}
      </div>
      <p className="client-quilt-note">
        Select an organization to learn more about its work. MECG publishes engagement details only after the client and our board approve them.
      </p>
    </div>
  );
}
