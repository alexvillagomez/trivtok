"use client";

import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  biomeForProgress,
  isBiome,
  mix,
  moonPhase,
  seeded,
  skyBodyPosition,
  type Biome,
  type DayPhase,
  type Season,
} from "@/lib/world";
import SceneryArt from "./SceneryArt";
import useJourneyMotion from "./useJourneyMotion";
import "./journey.css";

export type WorldPulse = { kind: "correct" | "wrong" | "miss"; id: number };
type Props = {
  season: Season;
  phase: DayPhase;
  now: Date;
  heat: number;
  progress: number;
  streak: number;
  pulse: WorldPulse | null;
};

const stops: Record<Biome, [string, string, string, string, string, string, string]> = {
  meadow: ["Meadow run", "#83c9cc", "#ffe7b8", "#afbea1", "#859f7b", "#808962", "#c9c782"],
  snow: ["Snowy peaks", "#93b9cb", "#f6e6d6", "#acbdc5", "#859da8", "#9ab6bd", "#eff1df"],
  jungle: ["Jungle trail", "#72b3ac", "#f4da9b", "#8cb292", "#568b71", "#49725e", "#a6b977"],
  desert: ["Canyon crossing", "#8bc6cb", "#ffdaab", "#e7b48c", "#ce916c", "#bc7859", "#f6c080"],
  ocean: ["Open ocean", "#79bdce", "#f7e4bc", "#8abbb6", "#62a7a6", "#458e96", "#c1e4cf"],
  underwater: ["Deep dive", "#52b6b4", "#12445b", "#397985", "#2d6371", "#244d60", "#82bda4"],
  sky: ["Cloud country", "#83b4d1", "#f7d1bf", "#c7b9bc", "#acb7c4", "#98a2b4", "#e0dbce"],
  space: ["Outer space", "#141d3c", "#534469", "#584e76", "#45465e", "#35334d", "#a6a5bf"],
  city: ["Night city", "#253451", "#bc8b9a", "#777b96", "#5c667c", "#485362", "#a3a096"],
};
const stars = seeded(83);
const starPts = Array.from({ length: 45 }, () => ({ x: stars() * 455, y: stars() * 311, r: 0.6 + stars() * 1.3 }));
const motes = seeded(901);
const particles = Array.from({ length: 18 }, () => ({
  x: motes() * 100,
  delay: motes() * -13,
  size: 0.65 + motes() * 0.8,
}));
const mountains = [
  "M0 0V-20L60 -48 100 -40 152 -101 185 -117 247 -56 293 -91 326 -80 382 -139 407 -146 464 -71 508 -84 563 -38 595 -68 656 -45 701 -109 731 -125 790 -55 840 -20V0Z",
  "M0 0V-12L86 -53 124 -41 173 -70 210 -56 264 -91 317 -48 364 -68 413 -39 451 -51 505 -102 554 -69 601 -83 667 -35 712 -55 771 -40 840 -12V0Z",
];

const WorldDefs = memo(function WorldDefs() {
  return (
    <>
      <SceneryArt />
      <defs>
        <linearGradient id="horizon" x2="0" y2="1">
          <stop className="sky-top" />
          <stop className="sky-bottom" offset=".84" />
        </linearGradient>
        <linearGradient id="mountain-ink" x2="0" y2="1">
          <stop className="ridge-peak" />
          <stop className="ridge-base" offset="1" />
        </linearGradient>
        <linearGradient id="ground-ink" x2="0" y2="1">
          <stop className="ground-top" />
          <stop className="ground-bottom" offset="1" />
        </linearGradient>
        <radialGradient id="planet-color" cx=".3" cy=".23" r=".85">
          <stop stopColor="#ffe0ad" />
          <stop offset=".6" stopColor="#de927f" />
          <stop offset="1" stopColor="#8a6595" />
        </radialGradient>
        <radialGradient id="sun-glow">
          <stop stopColor="#fff0bc" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff0bc" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nebula">
          <stop stopColor="#deb4bc" stopOpacity=".26" />
          <stop offset=".42" stopColor="#a88fc1" stopOpacity=".2" />
          <stop offset="1" stopColor="#b595bf" stopOpacity="0" />
        </radialGradient>
        <pattern id="scattered-stars" data-starfield patternUnits="userSpaceOnUse" width="455" height="311">
          {starPts.map((s, i) =>
            i % 9 ? (
              <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#fff3d7" />
            ) : (
              <path
                key={i}
                transform={`translate(${s.x} ${s.y})`}
                d="M0 -4 1 -1 4 0 1 1 0 4 -1 1 -4 0 -1 -1Z"
                fill="#fff2db"
              />
            ),
          )}
        </pattern>
        <pattern id="cloud-bank" data-clouds patternUnits="userSpaceOnUse" width="920" height="406">
          <use href="#land-cloud" transform="translate(80 101) scale(.83 .48)" />
          <use href="#land-cloud" transform="translate(363 132) scale(.48 .27)" />
          <use href="#land-cloud" transform="translate(676 69) scale(.95 .5)" />
          <use href="#land-cloud" transform="translate(788 186) scale(.48 .33)" />
          <path d="M20 110h81m548 -33h75m45 115h43" stroke="#fff2d8" strokeLinecap="round" strokeWidth="2" />
        </pattern>
        <pattern id="trail-flecks" data-flecks patternUnits="userSpaceOnUse" width="180" height="46">
          <path
            d="M8 18h8m23 17h13m18 -26h6m42 18h9m25 -11h15"
            stroke="#fff1ce"
            opacity=".29"
            strokeWidth="2.7"
            strokeLinecap="round"
          />
          <path
            d="M23 26h5m62 11h13m29 -31h7m30 29h6"
            stroke="#493e40"
            opacity=".24"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </pattern>
        <g id="peak-set">
          <path fill="url(#mountain-ink)" d={mountains[0]} />
          <path
            fill="var(--peak-light)"
            d="m100 -40 52 -61 33 -16 -19 30 -12 3 -15 17Zm229 -37 53 -62 25 -7 -17 29 -16 9 -12 1Zm340 12 32 -44 30 -16 -15 23 -11 7Z"
          />
          <path fill="var(--far)" opacity=".65" d={mountains[1]} />
        </g>
        <pattern id="peaks" width="840" height="225" patternUnits="userSpaceOnUse" y="-200">
          <use href="#peak-set" y="200" />
        </pattern>
        <g id="bird" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <path className="bird-wings" d="M-10 -3Q-4 -6 0 1Q4 -6 11 -4" />
        </g>
        <g id="reef-fish">
          <path fill="#f5c182" d="M-10 0q8 -12 20 -1q-9 12 -20 2l-7 5v-12Z" />
          <circle cx="6" cy="-1" r="1" fill="#305467" />
        </g>
      </defs>
    </>
  );
});

function Trekker() {
  return (
    <g transform="translate(-123.5 -124)">
      <ellipse className="axle-shadow" cx="119" cy="124" rx="85" ry="4.5" fill="#374442" opacity=".27" />
      <g className="drive-dust" fill="#fff0d5">
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx={44 - i * 11}
            cy={114 - i * 2}
            r={4 - i * 0.7}
            style={{ animationDelay: `${-0.25 * i}s` }}
          />
        ))}
      </g>
      <g className="rockets">
        <path fill="#717e94" stroke="#384a5a" strokeWidth="2.5" d="m46 72 -20 3 -3 19 27 2Z" />
        <g className="exhaust-flame">
          <path fill="#f49c67" d="M25 77Q3 77 -24 90Q4 102 25 90Z" />
          <path fill="#ffe6a3" d="M25 81Q8 80 -8 89Q13 92 25 87Z" />
        </g>
      </g>
      <g className="flight-wings">
        <path d="m80 76 24 -48 20 2 1 49Z" fill="#ddad65" stroke="#97624a" strokeWidth="3" />
      </g>
      <g className="diving">
        <path fill="#65bdb1" stroke="#397882" strokeWidth="3" d="M81 82 53 120Q80 122 111 94Z" />
        <g className="prop-wake" fill="none" stroke="#b5eddc" strokeWidth="1.6">
          {[0, 1, 2, 3].map((i) => (
            <circle key={i} cx="15" cy={83 + i * 1.5} r={2 + i} style={{ animationDelay: `${i * -0.32}s` }} />
          ))}
        </g>
      </g>
      <g className="prop-engine" transform="translate(27 84)">
        <path d="M0 0h13" stroke="#7f8674" strokeWidth="6" />
        <g className="prop-blades">
          <path
            d="M0 0Q-9 -10 -6 -21Q1 -22 2 -7L0 0Q10 14 5 22Q-2 21 -2 7Z"
            fill="#e1b86a"
            stroke="#8f785d"
            strokeWidth="2"
          />
        </g>
        <circle r="4" fill="#64787a" />
      </g>
      <g className="car-shell">
        <path
          d="M40 66Q48 47 77 44L99 22Q106 15 121 16L155 20Q167 23 178 48L185 55Q209 60 214 77L214 92Q209 105 195 105H56Q35 104 32 90L33 75Z"
          fill="#e97e52"
          stroke="#784e46"
          strokeWidth="3"
        />
        <path fill="#ffb379" d="M44 64Q54 50 77 48L88 47Q74 55 73 62Z" />
        <path fill="#bd6046" d="M35 88Q77 92 106 89L211 85 210 95Q203 103 191 103H54Q39 103 35 92Z" />
        <path fill="#f8d59c" d="M38 76q13 3 27 1h99l-4 5H64q-14 0 -28 -2Z" />
        <path fill="#a6d7d5" stroke="#566e71" strokeWidth="2.7" d="m82 46 21 -21q6 -6 17 -5l32 4q8 1 16 21Z" />
        <path fill="#d7f0dc" d="m91 43 20 -21 13 1 -14 20Zm44 0 12 -18 5 1 -11 17Z" />
        <path d="M127 21v24" stroke="#58767a" strokeWidth="3" />
        <path
          d="m92 51 -5 28q0 7 8 7h33m-1 -35h9"
          stroke="#a9614b"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
        />
        <path fill="#f5dcad" d="m112 57 9 10 -9 10 -9 -10Z" />
        <path fill="#497c77" d="m105 68 6 -8 2 4 2 -1 4 5Z" />
        <path fill="#5a666a" d="M86 14h79v5H86z" />
        <path stroke="#566367" strokeWidth="3" d="M98 15v7m52 -7v7" />
        <rect x="96" y="2" width="38" height="12" rx="3" fill="#a87550" stroke="#79624c" strokeWidth="2" />
        <path d="M104 3v10m21 -10v10" stroke="#e3c18b" strokeWidth="3" />
        <rect x="135" y="5" width="22" height="9" rx="3" fill="#6d978c" stroke="#516e65" strokeWidth="2" />
        <ellipse cx="200" cy="68" rx="6" ry="7.5" fill="#ffedaa" />
        <path d="M210 88h7" stroke="#677879" strokeWidth="5" strokeLinecap="round" />
        <circle cx="157" cy="35" r="2.7" fill="#324f56" />
        <path d="M176 79q7 6 14 0" fill="none" stroke="#834e42" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <g className="tires">
        {[73, 174].map((x) => (
          <g key={x} transform={`translate(${x} 102)`}>
            <g className="wheel-tuck">
              <circle r="22" fill="#37414a" stroke="#29323b" strokeWidth="2.5" />
              <circle r="13" fill="#d5ccae" stroke="#637074" strokeWidth="3" />
              <g data-wheel="">
                <path d="M0 -8v16m-7 -12 14 8m0 -8 -14 8" stroke="#72807d" strokeWidth="3" />
                <circle r="3.6" fill="#b8b9a8" />
                <path d="M-13 -12a18 18 0 0 1 8 -5" fill="none" stroke="#747b79" strokeWidth="2" />
              </g>
            </g>
          </g>
        ))}
      </g>
      <g className="flight-wings">
        <path d="m100 80 49 31 18 -7 -34 -28Z" fill="#e3b86b" stroke="#96694e" strokeWidth="2.5" />
      </g>
      <g className="diving">
        <path fill="#72bdb0" stroke="#397882" strokeWidth="2.6" d="m108 85 29 27 24 -3 -24 -26Z" />
      </g>
    </g>
  );
}

export default function World({ season, phase, now, heat, progress, streak, pulse }: Props) {
  const [preview] = useState(() => {
    const v = typeof window === "undefined" ? null : new URLSearchParams(location.search).get("biome");
    return isBiome(v) ? v : null;
  });
  const biome = preview ?? biomeForProgress(progress, streak);
  const view = useRef<SVGSVGElement>(null);
  useJourneyMotion(view, { biome, heat });
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const check = () => setHidden(document.hidden);
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  const [label, top, bottom, far, mid, earth, edge] = stops[biome];
  const landNight = !["space", "city", "underwater"].includes(biome) && phase === "night";
  const sky = skyBodyPosition(now);
  const skyTint = phase === "dusk" ? "#b18394" : "#f9d8b4";
  const warmth =
    biome === "space" || biome === "underwater" || biome === "city"
      ? 0
      : phase === "dusk"
        ? 0.34
        : phase === "dawn"
          ? 0.18
          : 0;
  const shade = (c: string, amount: number) => (landNight ? mix(c, "#283954", amount) : c);
  const style = {
    "--zenith": shade(mix(top, skyTint, warmth), 0.85),
    "--horizon": shade(mix(bottom, skyTint, warmth), 0.67),
    "--far": shade(far, 0.53),
    "--mid": shade(mid, 0.49),
    "--earth": shade(earth, 0.45),
    "--deep": shade(mix(earth, "#394751", 0.25), 0.52),
    "--edge": shade(edge, 0.4),
    "--peak-light": shade(mix(far, "#fff1d1", biome === "snow" ? 0.87 : 0.43), 0.45),
    "--season-glow":
      season === "spring"
        ? "#d9aba3"
        : season === "autumn"
          ? "#c6a66c"
          : season === "winter"
            ? "#b6d5ca"
            : "#86a969",
  } as CSSProperties;
  return (
    <div
      className={`journey biome-${biome} ${landNight ? "moonlit" : ""} ${hidden ? "paused" : ""} ${heat >= 0.7 ? "boosted" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <svg ref={view} className="journey-view" width="100%" height="100%" focusable="false">
        <WorldDefs />
        <rect width="100%" height="100%" fill="url(#horizon)" />
        <svg
          className="sun-or-moon"
          x={`${10 + sky.x * 76}%`}
          y={`${8 + sky.y * 34}%`}
          overflow="visible"
          width="1"
          height="1"
        >
          <circle r="120" fill="url(#sun-glow)" />
          <circle r="31" fill={landNight ? "#f5eed0" : "#ffe8a6"} />
          {landNight && (
            <ellipse
              cx="9"
              cy="-4"
              rx={5 + 18 * Math.abs(0.5 - moonPhase(now))}
              ry="21"
              fill="#c8c3bc"
              opacity=".5"
            />
          )}
        </svg>
        <rect className="scene-stars" width="100%" height="100%" fill="url(#scattered-stars)" />
        <svg className="deep-sky" x="39%" y="42%" width="1" height="1" overflow="visible">
          <ellipse rx="660" ry="64" fill="url(#nebula)" transform="rotate(-28)" />
          <path
            className="comet"
            d="m0 0 22 -10"
            fill="none"
            stroke="#fff3cc"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
        <svg className="ringed-world" x="79%" y="25%" overflow="visible" width="1" height="1">
          <ellipse rx="86" ry="16" transform="rotate(-19)" fill="none" stroke="#e7c3a1" strokeWidth="6" />
          <circle r="49" fill="url(#planet-color)" />
          <path d="M-84 0A84 15 0 0 0 84 0" transform="rotate(-19)" fill="none" stroke="#edd1b5" strokeWidth="5" />
          <circle r="8" cx="-79" cy="-48" fill="#cab3c0" />
        </svg>
        <rect className="scene-clouds" width="100%" height="61%" fill="url(#cloud-bank)" />
        <g className="water-light" fill="#c5f8d6">
          <path d="m50 0 -50 398v-136L24 0Zm190 0L48 530 181 0Zm270 0L206 620 400 0Zm230 0L560 460 697 0Z" />
        </g>
        <g data-mountains="">
          <rect x="0" y="-200" width="300%" height="200" fill="url(#peaks)" />
          <rect width="300%" height="65" fill="var(--far)" />
        </g>
        <path data-treeline="" fill="var(--far)" />
        <path data-far="" fill="var(--far)" />
        <path data-mid="" fill="var(--mid)" />
        <path
          data-contours=""
          transform="translate(0 12)"
          fill="none"
          stroke="var(--peak-light)"
          strokeWidth="2.4"
          strokeDasharray="45 84 15 5 21 122"
          strokeLinecap="round"
          opacity=".48"
        />
        <g data-landmarks="" />
        <g className="flying-birds" color="#536a70">
          <g className="flock">
            <use href="#bird" />
            <use href="#bird" x="23" y="-10" />
            <use href="#bird" x="42" y="-4" />
          </g>
        </g>
        <g className="swimming-fish">
          <g className="school">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <use key={i} href="#reef-fish" x={i * 16} y={Math.sin(i * 2.4) * 13} />
            ))}
          </g>
        </g>
        <g data-terrain="">
          <path data-ground="" fill="url(#ground-ink)" />
          <path data-pebbles="" fill="url(#trail-flecks)" />
          <path
            data-strata=""
            transform="translate(0 10)"
            fill="none"
            stroke="var(--edge)"
            strokeWidth="2"
            opacity=".58"
          />
          <path data-lip="" fill="none" stroke="var(--edge)" strokeWidth="6" />
          <g data-verge="" />
        </g>
        <g data-rig="">
          <g key={pulse?.id ?? 0} className={`rig-reaction ${pulse?.kind ?? ""}`}>
            <Trekker />
            {pulse?.kind === "correct" && (
              <g className="trail-sparks">
                {Array.from({ length: 12 }, (_, i) => (
                  <circle
                    key={i}
                    cx="0"
                    cy="-36"
                    r={2 + (i % 3)}
                    fill={["#ffe89a", "#a5e5cf", "#f8bf9c"][i % 3]}
                    style={
                      {
                        "--dx": `${Math.cos(i * 2.4) * 100}px`,
                        "--dy": `${-40 - Math.sin(i) * 46}px`,
                      } as CSSProperties
                    }
                  />
                ))}
              </g>
            )}
            {pulse?.kind === "wrong" && (
              <g className="motor-cough" fill="#8c8882">
                {[0, 1, 2].map((i) => (
                  <circle
                    key={i}
                    cx={-85 - i * 10}
                    cy={-35 - i * 2}
                    r={3 + i}
                    style={{ animationDelay: `${i * 0.06}s` }}
                  />
                ))}
              </g>
            )}
            {pulse?.kind === "miss" && (
              <g className="crosswind" fill="none" stroke="#c3dce0" strokeWidth="2" strokeLinecap="round">
                <path d="m-130 -70 32 -5m-58 16 34 -3m-9 8 18 -2" />
              </g>
            )}
          </g>
        </g>
      </svg>
      <div className="biome-air">
        {particles.map((p, i) => (
          <i key={i} style={{ left: `${p.x}%`, animationDelay: `${p.delay}s`, scale: p.size }} />
        ))}
      </div>
      <div className="journey-label">
        <span />
        {label}
      </div>
    </div>
  );
}
