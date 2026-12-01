"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getStoredHeat, getStoredName, isOnboarded, setOnboarded, setStoredHeat } from "@/lib/clientId";
import { HEAT_START, SEASON_PALETTES, mix, nextHeat } from "@/lib/world";
import Feed, { type ResultKind } from "./Feed";
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import { RustyLogo } from "./Brand";
import Onboarding from "./Onboarding";
import Profile from "./Profile";
import { useWorldClock } from "./useWorldClock";
import World, { type WorldPulse } from "./World";

// Top-level client shell: the living world behind everything, then either the
// first-run onboarding or the feed (+ the profile sheet). Owns "heat" — how well
// the player is doing right now — which the world turns into weather.

type Stage = "boot" | "onboarding" | "feed";

export default function App() {
  const clock = useWorldClock();
  const [stage, setStage] = useState<Stage>("boot");
  const [name, setName] = useState<string | null>(null);
  const [heat, setHeat] = useState(HEAT_START);
  const [streak, setStreak] = useState(0);
  const [progress, setProgress] = useState(0);
  const [pulse, setPulse] = useState<WorldPulse | null>(null);
  const [profileEntry, setProfileEntry] = useState<"main" | "signin" | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [feedKey, setFeedKey] = useState(0);
  const pulseId = useRef(0);

  useEffect(() => {
    setName(getStoredName());
    const params = new URLSearchParams(window.location.search);
    const heatParam = Number(params.get("heat"));
    const stored = getStoredHeat();
    if (params.has("heat") && Number.isFinite(heatParam)) setHeat(Math.min(1, Math.max(0, heatParam)));
    else if (stored !== null) setHeat(stored);
    setStage(isOnboarded() ? "feed" : "onboarding");
  }, []);

  useEffect(() => {
    const auth = getSupabaseBrowser()?.auth;
    if (!auth) {
      setSignedIn(false);
      return;
    }
    const { data } = auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, []);

  const onResult = useCallback((kind: ResultKind) => {
    if (kind !== "wrong") {
      setHeat((h) => {
        const n = nextHeat(h, kind);
        setStoredHeat(n);
        return n;
      });
    }
    if (kind === "correct" || kind === "correct_retry") {
      setStreak((value) => value + 1);
      setPulse({ kind: "correct", id: ++pulseId.current });
    } else if (kind === "wrong") {
      setPulse({ kind: "wrong", id: ++pulseId.current });
    } else if (kind === "miss") {
      setStreak(0);
      setPulse({ kind: "miss", id: ++pulseId.current });
    } else {
      setStreak((value) => Math.max(0, value - 1));
    }
  }, []);

  const onMove = useCallback((d: 1 | -1) => setProgress((p) => p + d), []);
  const closeProfile = useCallback(() => setProfileEntry(null), []);

  const palette = SEASON_PALETTES[clock?.season ?? "autumn"];
  const style = {
    "--accent": palette.accent,
    "--accent-ink": palette.accentInk,
    "--accent-soft": mix(palette.accent, "#ffffff", 0.84),
    "--accent-deep": mix(palette.accent, "#000000", 0.2),
  } as React.CSSProperties;

  const initial = (name ?? "").trim().charAt(0).toUpperCase();

  return (
    <main className={`app ${clock ? `phase-${clock.phase} season-${clock.season}` : ""}`} style={style}>
      {clock && (
        <World season={clock.season} phase={clock.phase} now={clock.now} heat={heat} progress={progress} streak={streak} pulse={pulse} />
      )}

      {stage === "onboarding" && (
        <Onboarding
          onStep={() => setProgress((p) => p + 1)}
          onDone={(n) => {
            setOnboarded(true);
            setName(n);
            setProgress((p) => p + 1);
            setStage("feed");
          }}
        />
      )}

      {stage === "feed" && (
        <>
          <header className="topbar">
            <div className="brand topbar-brand">
              <RustyLogo />
              <span className="wordmark">Rusty Trivia</span>
            </div>
            <div className="topbar-account">
              {signedIn === false && (
                <button className="guest-signin" onClick={() => setProfileEntry("signin")} aria-label="Sign in to save your topics and difficulty across devices">
                  <strong>Sign in to save</strong>
                  <span>topics &amp; difficulty</span>
                </button>
              )}
              <button className="avatar" onClick={() => setProfileEntry("main")} aria-label="Open your profile">
                {initial || <span className="avatar-dot" />}
              </button>
            </div>
          </header>
          <Feed key={feedKey} paused={profileEntry !== null} onResult={onResult} onMove={onMove} />
          {profileEntry !== null && (
            <Profile
              entry={profileEntry}
              name={name}
              onClose={closeProfile}
              onNameChange={setName}
              onAccountChange={() => setFeedKey((k) => k + 1)}
            />
          )}
        </>
      )}
    </main>
  );
}
