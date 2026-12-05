"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// The public pages' motion language, applied once per page from the marketing layout.
// Pages only use the usual classes; this finds what to animate:
//  - Section headings fill in word by word, left to right and line by line, as they enter.
//  - Photos open from a clipped inset while the image settles from a slight zoom.
//  - List rows rise 16px and their hairline draws across, a few at a time.
//  - On a fine pointer, one ink band follows the hovered row in the rush steps and Work's questions.
// The hero's scroll parallax is pure CSS (rush.css, scroll-driven animation).
// MOTION_BOOT adds `mx` to <html> before paint when motion is allowed, so nothing flashes
// at full strength first. With Reduce Motion, or if this never runs, the class is absent
// or removed and every element is simply in place.

export const MOTION_BOOT = `(function(){try{var d=document.documentElement;if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;d.classList.add('mx');setTimeout(function(){if(!d.classList.contains('mx-ready'))d.classList.remove('mx')},4000)}catch(e){}})();`;

const HEADINGS = "[data-rush] :is(h2.rush-display, h3.rush-display, .rush-hero-copy h1):not([data-ink])";
const PHOTOS = "[data-rush] :is(.rush-focus-list .rush-why-photo, .rush-chat-photo, .rush-step-photo, .rush-portrait, .rush-founders-photo, [data-reveal='photo']):not([data-in])";
const ROWS = "[data-rush] :is(.rush-rounds ol > li, .rush-traits dl > div, .rush-prepare > div, .rush-faq details, .rush-focus-list > li, .rush-questions li, .rush-engagement li, [data-reveal='row']):not([data-in])";
const MAX_STAGGER = 6;

function splitWords(heading: HTMLElement) {
  const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  for (const text of texts) {
    if (!text.data.trim()) continue;
    const fragment = document.createDocumentFragment();
    for (const part of text.data.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { fragment.append(part); continue; }
      const word = document.createElement("span");
      word.className = "mx-w";
      word.textContent = part;
      fragment.append(word);
    }
    text.replaceWith(fragment);
  }
  return Array.from(heading.querySelectorAll<HTMLElement>(".mx-w"));
}

// Delay each word by its line, then by how far along that line it sits, so the fill
// reads as one sweep per line instead of words popping in order.
function timeWords(words: HTMLElement[]) {
  const lines: { top: number; left: number; right: number; words: HTMLElement[] }[] = [];
  for (const word of words) {
    const { top, left, right } = word.getBoundingClientRect();
    let line = lines.find(l => Math.abs(l.top - top) < 6);
    if (!line) { line = { top, left, right, words: [] }; lines.push(line); }
    line.left = Math.min(line.left, left);
    line.right = Math.max(line.right, right);
    line.words.push(word);
  }
  lines.sort((a, b) => a.top - b.top).forEach((line, index) => {
    const width = Math.max(1, line.right - line.left);
    for (const word of line.words) {
      const along = (word.getBoundingClientRect().left - line.left) / width;
      word.style.setProperty("--mx-d", `${Math.round(index * 120 + along * 480)}ms`);
    }
  });
}

export default function PageMotion() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    if (!root.classList.contains("mx")) return;
    root.classList.add("mx-ready");
    const cleanups: (() => void)[] = [];

    // Headings: split, time, and fill when a third of the heading is on screen.
    const headingObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const heading = entry.target as HTMLElement;
        headingObserver.unobserve(heading);
        heading.setAttribute("data-ink", "run");
        const last = Math.max(0, ...Array.from(heading.querySelectorAll<HTMLElement>(".mx-w")).map(w => parseFloat(w.style.getPropertyValue("--mx-d")) || 0));
        window.setTimeout(() => heading.setAttribute("data-ink", "done"), last + 900);
      }
    }, { threshold: 0.35, rootMargin: "0px 0px -6% 0px" });
    for (const heading of document.querySelectorAll<HTMLElement>(HEADINGS)) {
      if (heading.closest(".rush-scrub") || heading.querySelector(".rush-scrub")) continue;
      const words = splitWords(heading);
      if (!words.length) continue;
      timeWords(words);
      heading.setAttribute("data-ink", "wait");
    }
    // Observe every waiting heading, including ones split by an earlier run of this effect.
    for (const heading of document.querySelectorAll<HTMLElement>("[data-rush] [data-ink='wait']")) headingObserver.observe(heading);
    cleanups.push(() => headingObserver.disconnect());

    // Photos and rows: arrive once, batched so a group entering together staggers.
    const arrive = (selector: string, threshold: number, step: number) => {
      const observer = new IntersectionObserver(entries => {
        let batch = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const element = entry.target as HTMLElement;
          observer.unobserve(element);
          element.style.setProperty("--mx-i", `${Math.min(batch, MAX_STAGGER - 1) * step}ms`);
          element.setAttribute("data-in", "");
          batch += 1;
        }
      }, { threshold, rootMargin: "0px 0px -8% 0px" });
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        element.setAttribute("data-mx", "");
        observer.observe(element);
      }
      cleanups.push(() => observer.disconnect());
    };
    arrive(PHOTOS, 0.2, 110);
    arrive(ROWS, 0.25, 70);

    // Focus sections: the reason crossing the middle of the screen lights its photo and rail mark.
    for (const section of document.querySelectorAll<HTMLElement>("[data-rush] .rush-focus")) {
      const focus = (index: string) => {
        for (const marked of section.querySelectorAll<HTMLElement>("[data-i]")) marked.toggleAttribute("data-on", marked.dataset.i === index);
      };
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) if (entry.isIntersecting) focus((entry.target.closest("li") as HTMLElement).dataset.i ?? "0");
      }, { rootMargin: "-38% 0px -38% 0px" });
      // Watch the reason's title, not the whole row, so the photo changes when the lit text does.
      for (const title of section.querySelectorAll<HTMLElement>(".rush-focus-list > li > h3")) observer.observe(title);
      cleanups.push(() => observer.disconnect());
    }

    // One ink band behind the hovered row (fine pointers only).
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      for (const list of document.querySelectorAll<HTMLElement>("[data-rush] :is(.rush-rounds ol, .rush-questions ul)")) {
        if (list.querySelector(".mx-band")) continue;
        const band = document.createElement("span");
        band.className = "mx-band";
        band.setAttribute("aria-hidden", "true");
        list.prepend(band);
        const rows = Array.from(list.querySelectorAll<HTMLElement>(":scope > li"));
        const show = (row: HTMLElement) => {
          band.style.transform = `translateY(${row.offsetTop}px)`;
          band.style.height = `${row.offsetHeight}px`;
          list.setAttribute("data-band", "");
          rows.forEach(r => r.toggleAttribute("data-hot", r === row));
        };
        const hide = () => { list.removeAttribute("data-band"); rows.forEach(r => r.removeAttribute("data-hot")); };
        const listeners = rows.map(row => { const on = () => show(row); row.addEventListener("pointerenter", on); return () => row.removeEventListener("pointerenter", on); });
        list.addEventListener("pointerleave", hide);
        cleanups.push(() => { listeners.forEach(off => off()); list.removeEventListener("pointerleave", hide); band.remove(); });
      }
    }

    return () => cleanups.forEach(clean => clean());
  }, [pathname]);

  return null;
}
