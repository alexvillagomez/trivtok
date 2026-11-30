"use client";

import { useEffect, useMemo, useState } from "react";
import {
  biomeForProgress,
  biomeSeed,
  isBiome,
  moonPhase,
  seeded,
  skyBodyPosition,
  type Biome,
  type DayPhase,
  type Season,
} from "@/lib/world";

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

const PALETTES: Record<Biome, { top: string; bottom: string; far: string; mid: string; ground: string }> = {
  meadow: { top: "#6ec8f2", bottom: "#d9f5dd", far: "#91d48b", mid: "#56b96c", ground: "#477d3c" },
  jungle: { top: "#2a8d82", bottom: "#b5e39b", far: "#287c5c", mid: "#175b46", ground: "#123d31" },
  desert: { top: "#58bde8", bottom: "#ffd49a", far: "#d47a4c", mid: "#a94f3c", ground: "#733a31" },
  ocean: { top: "#59c5f3", bottom: "#d8f6ff", far: "#54b8cc", mid: "#147da9", ground: "#075b87" },
  underwater: { top: "#087eaa", bottom: "#052e67", far: "#126d83", mid: "#07516d", ground: "#04344d" },
  sky: { top: "#4ca8ed", bottom: "#f1dfff", far: "#b9dcf4", mid: "#7cb6cf", ground: "#698998" },
  space: { top: "#05091f", bottom: "#1d1748", far: "#28245b", mid: "#171541", ground: "#0c0d25" },
  snow: { top: "#7db7df", bottom: "#eef8ff", far: "#c8dded", mid: "#8aaac1", ground: "#627c8f" },
  city: { top: "#17183b", bottom: "#613c74", far: "#343454", mid: "#20243f", ground: "#11162d" },
};

const BIOME_LABELS: Record<Biome, string> = {
  meadow: "Meadow run",
  jungle: "Jungle trail",
  desert: "Canyon crossing",
  ocean: "Open ocean",
  underwater: "Deep dive",
  sky: "Cloud country",
  space: "Outer space",
  snow: "Snowy peaks",
  city: "Night city",
};

function queryBiome(): Biome | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("biome");
  return isBiome(value) ? value : null;
}

export default function World({ season, phase, now, heat, progress, streak, pulse }: Props) {
  const [visible, setVisible] = useState(true);
  const [previewBiome, setPreviewBiome] = useState<Biome | null>(null);

  useEffect(() => {
    setPreviewBiome(queryBiome());
    const onVisibility = () => setVisible(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const biome = previewBiome ?? biomeForProgress(progress, streak);
  const palette = PALETTES[biome];
  const seed = biomeSeed(biome, progress);
  const speed = 22 - heat * 13;
  const body = skyBodyPosition(now);
  const reaction = pulse?.kind ?? "idle";

  return (
    <div
      className={`trek-world biome-${biome} phase-${phase} season-${season} heat-${heat >= 0.88 ? "blazing" : heat >= 0.7 ? "hot" : heat < 0.25 ? "cold" : "cruise"} ${visible ? "" : "trek-paused"}`}
      style={
        {
          "--world-top": palette.top,
          "--world-bottom": palette.bottom,
          "--world-far": palette.far,
          "--world-mid": palette.mid,
          "--world-ground": palette.ground,
          "--travel-time": `${speed.toFixed(2)}s`,
          "--heat": heat.toFixed(3),
          "--body-x": `${(body.x * 100).toFixed(1)}%`,
          "--body-y": `${(body.y * 52).toFixed(1)}%`,
        } as React.CSSProperties
      }
      aria-hidden="true"
    >
      <div className="trek-sky" />
      <SkyDetails biome={biome} phase={phase} moon={moonPhase(now)} seed={seed} />

      <div className="trek-biome" key={`${biome}-${Math.floor(progress / 4)}`}>
        <div className="trek-back trek-back-far" />
        <div className="trek-back trek-back-mid" />
        <PropStream biome={biome} seed={seed} />
        <div className="trek-surface">
          <i />
          <i />
        </div>
        <Ambient biome={biome} seed={seed + 73} />
      </div>

      <div className="trek-speed-lines">
        {Array.from({ length: 7 }, (_, i) => <i key={i} />)}
      </div>

      <div className={`trekker-wrap reaction-${reaction}`} key={pulse?.id ?? 0}>
        <Trekker biome={biome} hot={heat >= 0.7} />
      </div>

      <div className="trek-route-label">{BIOME_LABELS[biome]}</div>
      {pulse?.kind === "correct" && <Celebration biome={biome} seed={seed + pulse.id} />}
      {pulse?.kind === "wrong" && <div className="trek-sputter"><i /><i /><i /></div>}
      {pulse?.kind === "miss" && <div className={`trek-miss-weather miss-${biome}`}><i /><i /><i /></div>}
      <div className="trek-time-tint" />
    </div>
  );
}

function SkyDetails({ biome, phase, moon, seed }: { biome: Biome; phase: DayPhase; moon: number; seed: number }) {
  const dots = useMemo(() => {
    const rand = seeded(seed + 19);
    return Array.from({ length: biome === "space" ? 38 : 20 }, () => ({
      x: rand() * 100,
      y: rand() * 62,
      s: 1 + rand() * 2.5,
      d: rand() * -5,
    }));
  }, [biome, seed]);
  const dark = phase === "night" || phase === "dusk" || biome === "space" || biome === "city" || biome === "underwater";
  return (
    <>
      {dark && <div className="trek-stars">{dots.map((dot, i) => <i key={i} style={{ left: `${dot.x}%`, top: `${dot.y}%`, width: dot.s, height: dot.s, animationDelay: `${dot.d}s` }} />)}</div>}
      {biome !== "underwater" && biome !== "ocean" && (
        <div className={`trek-orb ${dark ? "moon" : "sun"}`}>
          {dark && <i style={{ transform: `scaleX(${0.35 + Math.abs(0.5 - moon)})` }} />}
        </div>
      )}
      {biome === "space" && <div className="trek-planet"><i /></div>}
    </>
  );
}

function PropStream({ biome, seed }: { biome: Biome; seed: number }) {
  const props = useMemo(() => {
    const rand = seeded(seed);
    return Array.from({ length: 11 }, (_, i) => ({
      x: i * 9.1 + rand() * 4,
      scale: 0.65 + rand() * 0.7,
      variant: Math.floor(rand() * 3),
      depth: rand(),
    }));
  }, [seed]);
  return (
    <div className="trek-props">
      <div className="trek-props-track">
        {[0, 1].flatMap((copy) => props.map((prop, i) => (
          <BiomeProp key={`${copy}-${i}`} biome={biome} variant={prop.variant} style={{ left: `${prop.x / 2 + copy * 50}%`, transform: `scale(${prop.scale})`, opacity: 0.68 + prop.depth * 0.32 }} />
        )))}
      </div>
    </div>
  );
}

function BiomeProp({ biome, variant, style }: { biome: Biome; variant: number; style: React.CSSProperties }) {
  if (biome === "city") {
    return <svg className="trek-prop prop-city" style={style} viewBox="0 0 60 110"><rect x="5" y={18 - variant * 6} width="50" height={92 + variant * 6} rx="3" /><g>{Array.from({ length: 12 }, (_, i) => <rect key={i} x={13 + (i % 3) * 14} y={28 + Math.floor(i / 3) * 17 - variant * 5} width="6" height="8" />)}</g></svg>;
  }
  if (biome === "space") {
    return <svg className="trek-prop prop-space" style={style} viewBox="0 0 70 70"><path d={variant === 0 ? "M10 35 19 15 46 8 62 27 54 53 25 61Z" : "M8 31 27 9 58 20 64 45 38 62 13 52Z"} /><circle cx="29" cy="28" r="7" /><circle cx="47" cy="40" r="5" /></svg>;
  }
  if (biome === "underwater") {
    return <svg className="trek-prop prop-underwater" style={style} viewBox="0 0 80 100"><path d={variant === 0 ? "M34 100V35Q15 20 18 5Q40 17 42 42Q54 16 68 12Q72 34 45 55V100Z" : "M25 100Q18 74 29 57T30 18M42 100Q55 73 43 52T54 8M56 100Q44 79 61 60T66 29"} /><path d="M8 88Q22 52 39 88T72 88V100H8Z" /></svg>;
  }
  if (biome === "ocean") {
    return <svg className="trek-prop prop-ocean" style={style} viewBox="0 0 100 80"><path d="M5 70Q28 38 51 68Q69 42 94 70Z" /><path d="M49 66V18L79 49H49Z" /><path d="M49 18 30 50H49Z" /></svg>;
  }
  if (biome === "sky") {
    return <svg className="trek-prop prop-sky" style={style} viewBox="0 0 110 80"><path d="M8 42Q14 25 31 31Q39 7 62 21Q83 15 89 37Q104 37 103 52Q101 64 84 64H23Q7 63 8 42Z" /><path d="M25 62 54 79 85 62Z" /></svg>;
  }
  if (biome === "desert") {
    return variant === 0
      ? <svg className="trek-prop prop-desert" style={style} viewBox="0 0 70 110"><path d="M31 108V15Q31 5 40 5T49 15V42Q49 50 57 50V32H68V52Q68 65 54 65H49V108Z" /><path d="M31 76H20Q5 76 5 62V43H16V58Q16 64 23 64H31Z" /></svg>
      : <svg className="trek-prop prop-mesa" style={style} viewBox="0 0 100 80"><path d="M5 78 24 37 32 35 37 15H69L74 39 86 45 97 78Z" /></svg>;
  }
  if (biome === "snow") {
    return <svg className="trek-prop prop-snow" style={style} viewBox="0 0 80 110"><rect x="36" y="72" width="8" height="36" /><path d="M40 2 14 49H27L8 80H72L53 49H66Z" /><path d="M40 2 29 22 40 18 50 23Z" /></svg>;
  }
  if (biome === "jungle") {
    return <svg className="trek-prop prop-jungle" style={style} viewBox="0 0 90 120"><path d="M39 118Q44 73 42 36" /><path d="M43 39Q10 34 4 10Q34 7 47 31Q57 1 85 4Q84 31 50 39Q80 42 83 65Q57 67 45 45Q27 69 5 58Q12 36 43 39Z" /></svg>;
  }
  return <svg className="trek-prop prop-meadow" style={style} viewBox="0 0 80 100"><rect x="36" y="50" width="8" height="50" rx="3" /><circle cx="40" cy="35" r="27" /><circle cx="24" cy="29" r="16" /><circle cx="57" cy="25" r="18" /></svg>;
}

function Ambient({ biome, seed }: { biome: Biome; seed: number }) {
  const rand = useMemo(() => seeded(seed), [seed]);
  if (biome === "underwater") {
    return <div className="trek-bubbles">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ left: `${rand() * 100}%`, width: 5 + rand() * 10, height: 5 + rand() * 10, animationDelay: `${-rand() * 8}s` }} />)}<span className="fish-school">{Array.from({ length: 5 }, (_, i) => <b key={i} />)}</span></div>;
  }
  if (biome === "sky") return <div className="trek-birds">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div>;
  if (biome === "snow") return <div className="trek-snowfall">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ left: `${rand() * 100}%`, animationDelay: `${-rand() * 7}s` }} />)}</div>;
  if (biome === "jungle") return <div className="trek-vines"><i /><i /><i /></div>;
  if (biome === "ocean") return <div className="trek-spray"><i /><i /><i /><i /></div>;
  return null;
}

function Trekker({ biome, hot }: { biome: Biome; hot: boolean }) {
  const mode = biome === "underwater" || biome === "ocean" ? "marine" : biome === "sky" ? "flight" : biome === "space" ? "rocket" : "drive";
  return (
    <svg className={`trekker mode-${mode} ${hot ? "is-hot" : ""}`} viewBox="0 0 230 130">
      <g className="trekker-shadow"><ellipse cx="112" cy="115" rx="73" ry="10" /></g>
      <g className="trekker-exhaust"><circle cx="31" cy="83" r="7" /><circle cx="18" cy="79" r="5" /><circle cx="8" cy="82" r="3" /></g>
      <g className="trekker-boost"><path d="M42 73Q4 89 40 98Z" /><path d="M45 82Q17 94 43 104Z" /></g>
      <g className="trekker-wings"><path d="M78 72 111 27 143 72Z" /><path d="M101 87 142 111 151 84Z" /><g className="trekker-rotor"><rect x="106" y="15" width="12" height="31" rx="5" /><rect x="66" y="10" width="93" height="8" rx="4" /></g></g>
      <g className="trekker-fins"><path d="M93 93 64 122 126 101Z" /><path d="M147 93 177 119 165 91Z" /><g className="trekker-prop"><circle cx="36" cy="84" r="6" /><path d="M34 80Q14 49 29 45Q43 58 38 81M34 88Q13 112 28 119Q44 106 38 88" /></g></g>
      <g className="trekker-body">
        <path d="M45 58Q54 43 78 39L103 16Q110 10 124 12L157 17Q168 19 175 38L185 55Q207 60 211 77L207 94Q201 102 190 102H55Q38 101 34 88L36 70Q38 62 45 58Z" />
        <path className="trekker-bumper" d="M39 82H211V94Q207 103 193 103H55Q40 102 36 91Z" />
        <path className="trekker-window" d="M83 41 106 20Q111 16 121 17L153 22Q158 23 163 40Z" />
        <path className="trekker-window-split" d="M127 18V41" />
        <rect className="trekker-rack" x="84" y="8" width="82" height="8" rx="4" />
        <circle className="trekker-light" cx="194" cy="70" r="8" />
        <circle className="trekker-eye" cx="153" cy="30" r="3" />
        <path className="trekker-smile" d="M177 78Q185 84 193 78" />
      </g>
      <g className="trekker-wheels">
        {[73, 174].map((x) => <g className="trekker-wheel" key={x} transform={`translate(${x} 102)`}><circle r="22" /><circle r="12" /><path d="M-9 0H9M0-9V9M-6-6 6 6M6-6-6 6" /></g>)}
      </g>
    </svg>
  );
}

function Celebration({ biome, seed }: { biome: Biome; seed: number }) {
  const pieces = useMemo(() => {
    const rand = seeded(seed);
    return Array.from({ length: 16 }, (_, i) => ({ x: (rand() - 0.5) * 250, y: -50 - rand() * 150, d: rand() * 0.2, i }));
  }, [seed]);
  return <div className={`trek-celebration celebrate-${biome}`}>{pieces.map((p) => <i key={p.i} style={{ "--dx": `${p.x}px`, "--dy": `${p.y}px`, animationDelay: `${p.d}s` } as React.CSSProperties} />)}</div>;
}
