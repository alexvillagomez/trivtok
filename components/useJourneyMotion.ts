"use client";

import { useEffect, useRef, type RefObject } from "react";
import { seeded, type Biome } from "@/lib/world";
import { landmarks } from "./SceneryArt";

type Motion = { biome: Biome; heat: number };
const TAU = Math.PI * 2;
const wave = (x: number) => 19 * Math.sin(x / 152) + 10 * Math.sin(x / 71 + 1.8) + 3 * Math.sin(x / 39);
const tide = (x: number) => 5 * Math.sin(x / 56) + 2.3 * Math.sin(x / 26);
const blend = (a: number, b: number, t: number) => a + (b - a) * t;
const toward = (a: number, b: number, t: number) => (Math.abs(a - b) < 0.001 ? b : blend(a, b, t));
const farHeight = (x: number) => 25 * Math.sin(x / 172 + 2) + 14 * Math.sin(x / 87);
const midHeight = (x: number) => 24 * Math.sin(x / 118) + 11 * Math.cos(x / 65);
const round = (n: number) => n.toFixed(2);

function landmarkFor(kind: Biome, index: number) {
  const options = [...landmarks[kind]];
  const group = Math.floor(index / options.length);
  const rand = seeded(277 + Math.imul(group, 1399));
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options[index - group * options.length];
}

function ridge(width: number, height: number, surface: (x: number) => number) {
  const pts = [];
  for (let x = -12; x < width + 14; x += 12) pts.push(`${x} ${round(surface(x))}`);
  const line = "M" + pts.join(" L");
  return { line, fill: line + ` V${height + 4} H-12Z` };
}

type Prop = { slot: number; kind: Biome; x: number; scale: number; lift: number; art: string };

export default function useJourneyMotion(svg: RefObject<SVGSVGElement | null>, motion: Motion) {
  const latest = useRef(motion);
  const invalidate = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = motion;
    invalidate.current();
  }, [motion.biome, motion.heat]);

  useEffect(() => {
    const root = svg.current;
    if (!root) return;
    const prefersStill = matchMedia("(prefers-reduced-motion: reduce)");
    const select = <T extends SVGElement>(name: string) => root.querySelector<T>(name)!;
    const far = select("path[data-far]"),
      mid = select("path[data-mid]");
    const ground = select("path[data-ground]"),
      lip = select("path[data-lip]"),
      pebbles = select("path[data-pebbles]");
    const strata = select("path[data-strata]"),
      flecks = select("[data-flecks]");
    const rig = select("[data-rig]");
    let wheels = root.querySelectorAll<SVGElement>("[data-wheel]");
    const mountain = select("[data-mountains]"),
      terrain = select("[data-terrain]");
    const stars = select("[data-starfield]"),
      clouds = select("[data-clouds]");
    const slotsLayer = select("[data-landmarks]");
    const treeline = select("[data-treeline]"),
      contours = select("[data-contours]");
    const verge = select("[data-verge]");
    let width = 1,
      height = 1,
      carScale = 1,
      frame = 0,
      last = 0,
      elapsed = 0,
      travel = 38;
    let water = 0,
      flight = 0,
      space = 0,
      submerged = 0,
      flat = 0,
      speed = 68;
    let initial = true,
      previousBiome = latest.current.biome;
    let incoming = 1;
    const previousMix = new Map<Biome, number>([[previousBiome, 1]]);
    const slots = new Map<number, { el: SVGUseElement; prop: Prop }>();
    const sprigs = new Map<number, SVGUseElement>();

    function render(dt: number) {
      const { biome, heat } = latest.current;
      const still = prefersStill.matches;
      const approach = initial || still ? 1 : 1 - Math.exp(-dt / 1.35);
      if (biome !== previousBiome) {
        for (const [kind, weight] of previousMix) previousMix.set(kind, weight * (1 - incoming));
        previousMix.set(previousBiome, (previousMix.get(previousBiome) ?? 0) + incoming);
        previousBiome = biome;
        incoming = 0;
        if (still) {
          for (const { el } of slots.values()) el.remove();
          for (const el of sprigs.values()) el.remove();
          slots.clear();
          sprigs.clear();
        }
      }
      incoming = toward(incoming, 1, initial || still ? 1 : 1 - Math.exp(-dt / 2));
      water = toward(water, Number(biome === "ocean" || biome === "underwater"), approach);
      submerged = toward(submerged, Number(biome === "underwater"), approach);
      flight = toward(flight, Number(["space", "sky", "underwater"].includes(biome)), approach);
      space = toward(space, Number(biome === "space" || biome === "sky"), approach);
      flat = toward(flat, Number(biome === "city"), approach);
      speed = toward(speed, 46 + heat * 105, approach);
      travel += speed * dt;
      elapsed += dt;
      initial = false;
      const farBase = height * 0.73 + space * height * 0.36 + submerged * height * 0.08;
      const midBase = height * 0.81 + space * height * 0.32 + submerged * height * 0.065;
      const surface = (x: number) =>
        height -
        60 +
        submerged * 37 +
        space * 124 +
        blend(wave(x + travel) * (1 - 0.72 * flat), tide(x + travel), water);
      const farLine = (x: number) => farBase + farHeight(x + travel * 0.19);
      const midLine = (x: number) => midBase + midHeight(x + travel * 0.47);
      far.setAttribute("d", ridge(width, height, farLine).fill);
      const hills = ridge(width, height, midLine);
      mid.setAttribute("d", hills.fill);
      contours.setAttribute("d", hills.line);
      const treeOffset = travel * 0.21;
      const silhouettes = [];
      for (let j = Math.floor(treeOffset / 16) - 1; j < (width + treeOffset) / 16 + 1; j++) {
        const x = j * 16 - treeOffset,
          y = farLine(x) + 4,
          size = 10 + 8 * Math.sin(j * 14.3);
        silhouettes.push(`M${round(x - 7)} ${round(y)} l7 -${round(size)} 7 ${round(size)}Z`);
      }
      treeline.setAttribute("d", silhouettes.join(""));
      const trail = ridge(width, height, surface);
      for (const path of [ground, pebbles]) path.setAttribute("d", trail.fill);
      for (const path of [lip, strata]) path.setAttribute("d", trail.line);
      lip.style.opacity = String((1 - submerged) * (1 - space));
      strata.style.opacity = String((1 - water) * (1 - space));
      flecks.setAttribute("patternTransform", `translate(${-(travel % 180)} 0)`);
      terrain.style.opacity = String(1 - space);
      mountain.setAttribute("transform", `translate(${-((travel * 0.1) % 840)} ${farBase + 12})`);
      mountain.style.opacity = String(1 - Math.max(water, space));
      stars.setAttribute("patternTransform", `translate(${-((travel * 0.055) % 455)} 0)`);
      clouds.setAttribute("patternTransform", `translate(${-((travel * 0.095) % 920)} 0)`);

      // A landmark gets its biome once, on entering the right edge. Its neighbors
      // can come from either habitat in a transition, even after rapid skipping.
      const spacing = 103,
        offset = travel * 0.64;
      const first = Math.floor((offset - 125) / spacing),
        end = Math.ceil((width + offset + 125) / spacing);
      for (const [i, slot] of slots)
        if (i < first || i > end) {
          slot.el.remove();
          slots.delete(i);
        }
      for (let i = first; i <= end; i++) {
        let slot = slots.get(i);
        if (!slot) {
          const rand = seeded(3291 + Math.imul(i, 27183));
          let kind = biome;
          let pick = rand();
          if (pick > incoming && incoming < 1) {
            pick = (pick - incoming) / (1 - incoming);
            for (const [k, w] of previousMix) {
              pick -= w;
              if (pick <= 0) {
                kind = k;
                break;
              }
            }
          }
          const art = landmarkFor(kind, i);
          const prop = {
            slot: i,
            kind,
            art,
            x: i * spacing + rand() * 54,
            scale: 0.48 + rand() * 0.57,
            lift: rand(),
          };
          const el = document.createElementNS("http://www.w3.org/2000/svg", "use");
          el.setAttribute("href", `#land-${art}`);
          slotsLayer.appendChild(el);
          slot = { el, prop };
          slots.set(i, slot);
        }
        const p = slot.prop,
          x = p.x - offset;
        let y = midLine(x) + 9 + p.lift * 24;
        if (p.kind === "space" || p.kind === "sky")
          y = height * (0.19 + p.lift * 0.7) + 12 * Math.sin(elapsed * 0.32 + p.slot);
        if (p.kind === "underwater") y = height - 10 + 12 * Math.sin(p.x / 83);
        if (p.kind === "ocean") y = surface(x) - 14 - p.lift * 18;
        const sway =
          p.kind === "space"
            ? 14 * Math.sin(elapsed * 0.22 + i)
            : p.art === "kelp"
              ? 5 * Math.sin(elapsed * 1.4 + i)
              : 0;
        slot.el.setAttribute(
          "transform",
          `translate(${round(x)} ${round(y)}) scale(${round(p.scale)}) rotate(${round(sway)})`,
        );
      }

      const nearFirst = Math.floor((travel - 80) / 118),
        nearEnd = Math.ceil((width + travel + 80) / 118);
      for (const [i, el] of sprigs)
        if (i < nearFirst || i > nearEnd) {
          el.remove();
          sprigs.delete(i);
        }
      for (let i = nearFirst; i <= nearEnd; i++) {
        let el = sprigs.get(i);
        if (!el) {
          const accents: Record<Biome, string> = {
            meadow: i % 3 ? "verge" : "meadow-flowers",
            jungle: "fern",
            snow: "snowbank",
            desert: "rock",
            city: "rock",
            ocean: "wave",
            underwater: "coral",
            sky: "cloud",
            space: "asteroid",
          };
          el = document.createElementNS("http://www.w3.org/2000/svg", "use");
          el.setAttribute("href", "#land-" + accents[biome]);
          verge.appendChild(el);
          sprigs.set(i, el);
        }
        const x = i * 118 + 35 * Math.sin(i * 72.6) - travel;
        el.setAttribute(
          "transform",
          `translate(${round(x)} ${round(surface(x) + 3)}) scale(${round(0.33 + 0.12 * Math.sin(i * 3.1))})`,
        );
      }
      const scale = carScale;
      const cx =
        width * (width < 680 ? 0.43 : 0.38) +
        flight * Math.min(width * 0.12, 150) * (0.74 * Math.sin(elapsed * 0.34) + 0.26 * Math.sin(elapsed * 0.61));
      const halfBase = 50.5 * scale;
      const rear = surface(cx - halfBase),
        front = surface(cx + halfBase);
      const floatY =
        height * 0.815 + Math.min(50, height * 0.058) * Math.sin(elapsed * 0.62) + 7 * Math.sin(elapsed * 1.12);
      const pitch = blend(
        (Math.atan2(front - rear, 2 * halfBase) * 180) / Math.PI,
        6 * Math.cos(elapsed * 0.62),
        flight,
      );
      const y = blend((rear + front) / 2 + water * 4, floatY, flight);
      rig.setAttribute("transform", `translate(${round(cx)} ${round(y)}) rotate(${round(pitch)}) scale(${scale})`);
      const angle = ((travel / (TAU * 22 * scale)) * 360) % 360;
      if (!wheels[0]?.isConnected) wheels = root!.querySelectorAll<SVGElement>("[data-wheel]");
      for (const wheel of wheels) wheel.setAttribute("transform", `rotate(${round(angle)})`);
    }
    function tick(now: number) {
      frame = 0;
      render(last ? Math.min((now - last) / 1000, 0.064) : 0);
      last = now;
      if (!prefersStill.matches && !document.hidden) frame = requestAnimationFrame(tick);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      if (!document.hidden) tick(performance.now());
    }
    function resize() {
      if (!root) return;
      const rect = root.getBoundingClientRect();
      const unit = Math.max(0.55, Math.min(1.18, rect.height / 765, rect.width / 690));
      width = rect.width / unit;
      height = rect.height / unit;
      carScale = Math.min(1.12, Math.max(0.73, rect.width / 895)) / unit;
      root.setAttribute("viewBox", `0 0 ${width} ${height}`);
      refresh();
    }
    invalidate.current = () => {
      if (prefersStill.matches) refresh();
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(root);
    resize();
    document.addEventListener("visibilitychange", refresh);
    prefersStill.addEventListener("change", refresh);
    return () => {
      invalidate.current = () => {};
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", refresh);
      prefersStill.removeEventListener("change", refresh);
      for (const { el } of slots.values()) el.remove();
      for (const el of sprigs.values()) el.remove();
    };
  }, [svg]);
}
