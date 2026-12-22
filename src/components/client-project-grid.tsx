"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

export type ClientProjectProfile = {
  readonly name: string;
  readonly logo: string;
  readonly industry: string;
  readonly description: string;
  readonly website: string;
  readonly websiteLabel?: string;
};

export default function ClientProjectGrid({
  projects,
}: {
  readonly projects: readonly ClientProjectProfile[];
}) {
  const [selectedName, setSelectedName] = useState("");
  const profileRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selectedName) profileRef.current?.focus();
  }, [selectedName]);
  function closeProfile() {
    setSelectedName("");
    triggerRef.current?.focus();
  }
  const selectedProject = useMemo(
    () => projects.find((project) => project.name === selectedName),
    [projects, selectedName],
  );
  const selectedIndex = projects.findIndex((project) => project.name === selectedName);
  // On the three-column phone grid the profile opens directly under the tapped row.
  const phoneOrder = Math.min(Math.floor(selectedIndex / 3) * 3 + 2, projects.length - 1) * 2 + 1;

  if (!projects.length) return null;

  return (
    <div className="mt-6">

      <div className="client-directory-grid grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-mecg-navy/10 lg:grid-cols-5">
        {projects.map((project, index) => {
          const selected = project.name === selectedName;

          return (
            <button
              key={project.name}
              type="button"
              aria-controls={selected ? "selected-client-profile" : undefined}
              aria-pressed={selected}
              aria-expanded={selected}
              aria-label={`View information about ${project.name}`}
              onClick={event => { triggerRef.current = event.currentTarget; setSelectedName(selected ? "" : project.name); }}
              style={{ order: index * 2 }}
              className={`group relative flex min-h-28 cursor-pointer sm:min-h-44 flex-col items-center justify-center overflow-hidden bg-white px-1 py-4 text-center sm:p-5 transition-colors duration-150 hover:bg-mecg-blue/[0.045] ${
                selected ? "bg-mecg-blue/10 inset-ring-2 inset-ring-mecg-blue/80" : ""
              }`}
            >
              <span className="relative h-10 w-full max-w-40 shrink-0 transition-transform sm:h-16 lg:h-20 duration-150 group-hover:-translate-y-1 group-focus-visible:-translate-y-1">
                <Image
                  src={project.logo}
                  alt=""
                  fill
                  className={`object-contain transition-[filter,opacity] duration-200 ${selected ? "" : "opacity-80 grayscale group-hover:opacity-100 group-hover:grayscale-0 group-focus-visible:opacity-100 group-focus-visible:grayscale-0"}`}
                  sizes="160px"
                />
              </span>
              <span className={`mt-3 text-xs sm:mt-4 sm:text-sm leading-snug font-semibold tracking-heading sm:tracking-normal transition-opacity duration-150 ${selected ? "text-mecg-blue" : "text-mecg-navy"}`}>
                {project.name}
              </span>
              <span className="mt-0.5 hidden text-sm leading-snug text-muted sm:block">{project.industry}</span>
            </button>
          );
        })}
      {selectedProject ? (
        <article
          id="selected-client-profile"
          ref={profileRef}
          tabIndex={-1}
          aria-labelledby="selected-client-title"
          onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); closeProfile(); } }}
          style={{ "--phone-order": phoneOrder } as CSSProperties}
          className="col-span-full order-[var(--phone-order)] grid bg-public-ground sm:order-[9999] lg:grid-cols-[0.72fr_1.28fr]"
        >
        <div className="hidden min-h-52 items-center justify-center bg-white/75 p-8 sm:flex lg:min-h-72">
          <div className="relative h-28 w-full max-w-56 sm:h-36">
            <Image
              key={selectedProject.logo}
              src={selectedProject.logo}
              alt={`${selectedProject.name} logo`}
              fill
              className="object-contain"
              sizes="224px"
            />
          </div>
        </div>

        <div className="flex flex-col justify-center p-6 sm:p-8 lg:p-10">
          <div className="flex items-start justify-between gap-4">
            <p className="text-sm font-semibold text-mecg-blue">{selectedProject.industry}</p>
            <button type="button" onClick={closeProfile} className="button-secondary" aria-label="Close organization details">Close <span aria-hidden="true">×</span></button>
          </div>
          <h3 id="selected-client-title" className="mt-3 text-3xl font-semibold tracking-display sm:text-4xl">
            {selectedProject.name}
          </h3>
          <p className="mt-5 max-w-2xl text-lg leading-8 text-muted">
            {selectedProject.description}
          </p>

          <div className="mt-7 border-t border-line pt-5">
            <p className="text-sm font-semibold text-muted">
              MECG engagement
            </p>
            <p className="mt-2 leading-7 text-muted">
              MECG has worked with {selectedProject.name}. The project scope, methods, deliverables, and outcomes are pending approval for public release.
            </p>
          </div>

          <a
            href={selectedProject.website}
            target="_blank"
            rel="noreferrer"
            className="button-secondary mt-7 self-start"
            aria-label={`${selectedProject.websiteLabel ?? `Visit ${selectedProject.name}`} in a new tab`}
          >
            {selectedProject.websiteLabel ?? `Visit ${selectedProject.name}`} <span aria-hidden="true">↗</span>
          </a>
        </div>
        </article>
      ) : null}
      </div>
      <p className="mt-4 max-w-3xl text-base leading-6 text-muted">
        Select an organization to learn more about its work. MECG publishes engagement details only after the client and our board approve them.
      </p>
    </div>
  );
}
