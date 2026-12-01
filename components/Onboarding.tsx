"use client";

import { useEffect, useState } from "react";
import { getProfile, getTopics, saveInterests, saveName } from "@/app/actions";
import { getStoredName, getUserId, setStoredName } from "@/lib/clientId";
import type { PublicTopic } from "@/lib/types";
import AuthForm from "./AuthForm";
import { RustyLogo } from "./Brand";
import InterestPicker from "./InterestPicker";
import { HeartIcon } from "./icons";

// First-run flow, centered over the world: welcome → name → guide → interests →
// save progress (account) or continue as a guest. Each step drives the little
// car forward one hill.

type Step = "welcome" | "name" | "guide" | "interests" | "account" | "returning";

type Props = {
  onStep: () => void;
  onDone: (name: string | null) => void;
};

export default function Onboarding({ onStep, onDone }: Props) {
  const [step, setStep] = useState<Step>("welcome");
  const [name, setName] = useState(getStoredName() ?? "");
  const [topics, setTopics] = useState<PublicTopic[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<"signup" | "signin" | null>(null);

  useEffect(() => {
    getTopics().then(setTopics).catch(() => setTopics([]));
  }, []);

  const go = (next: Step) => {
    setError(null);
    setStep(next);
    onStep();
  };

  async function submitName(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean) {
      setError("Tell us what to call you.");
      return;
    }
    setBusy(true);
    const res = await saveName(getUserId(), clean);
    setBusy(false);
    const saved = res.ok ? res.name : clean.slice(0, 24);
    setStoredName(saved);
    setName(saved);
    go("guide");
  }

  async function submitInterests() {
    if (picked.length === 0 && topics && topics.length > 0) {
      setError("Pick at least one — it helps us start you off right.");
      return;
    }
    setBusy(true);
    if (picked.length > 0) {
      const res = await saveInterests(getUserId(), picked);
      if (!res.ok) {
        setBusy(false);
        setError(res.error);
        return;
      }
    }
    setBusy(false);
    go("account");
  }

  async function signedIn(result: { userId: string; name: string | null }) {
    // A returning player may already have a name on their account.
    let finalName = result.name ?? (name.trim() || null);
    if (!finalName) {
      const prof = await getProfile(result.userId);
      if (prof.ok) finalName = prof.profile.name;
    }
    if (finalName) setStoredName(finalName);
    onDone(finalName);
  }

  return (
    <div className="onboarding">
      <div className="panel" key={step}>
        {step === "welcome" && (
          <>
            <h1 className="brand welcome-brand">
              <RustyLogo />
              <span className="wordmark big">Rusty Trivia</span>
            </h1>
            <p className="lede">Meet your ride, Rusty.</p>
            <p className="muted">Those freckles are rust. Hop in and answer trivia as Rusty drives, dives, and flies from one world to the next.</p>
            <div className="stack">
              <button className="btn primary wide" onClick={() => go("name")}>
                Get started
              </button>
              <button className="btn link" onClick={() => go("returning")}>
                I already have an account
              </button>
            </div>
          </>
        )}

        {step === "returning" && (
          <>
            <h2>Welcome back</h2>
            <p className="muted">Sign in to pick up where you left off.</p>
            <AuthForm initialMode="signin" onSignedIn={signedIn} />
            <button className="btn link" onClick={() => go("welcome")}>
              Back
            </button>
          </>
        )}

        {step === "name" && (
          <form onSubmit={submitName} className="stack">
            <h2>First things first</h2>
            <p className="muted">What should we call you?</p>
            <input
              className="field big"
              autoFocus
              maxLength={24}
              autoComplete="given-name"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {error && <p className="auth-msg error">{error}</p>}
            <button className="btn primary wide" type="submit" disabled={busy}>
              Continue
            </button>
          </form>
        )}

        {step === "guide" && (
          <>
            <h2>Nice to meet you, {name}</h2>
            <p className="muted">Type a guess or reveal the answer. Swipe up for the next question.</p>
            <div className="onboarding-like">
              <HeartIcon />
              <p>Tap the heart when you like a question. With an account, you’ll get more trivia like it in your feed.</p>
            </div>
            <button className="btn primary wide" onClick={() => go("interests")}>Choose my topics</button>
          </>
        )}

        {step === "interests" && (
          <>
            <h2>What are you into?</h2>
            <p className="muted">Pick a few things you’re into. You can change these anytime.</p>
            <InterestPicker topics={topics} selected={picked} onChange={setPicked} showCheck={false} />
            {error && <p className="auth-msg error">{error}</p>}
            <button className="btn primary wide" onClick={submitInterests} disabled={busy}>
              {picked.length > 0 ? `Continue with ${picked.length}` : "Continue"}
            </button>
          </>
        )}

        {step === "account" && (
          <>
            <h2>Save your progress?</h2>
            <p className="muted">
              Sign in to save your favorite topics and difficulty across devices. Rusty will pick up where you left off.
            </p>
            {authMode ? (
              <AuthForm initialMode={authMode} onSignedIn={signedIn} />
            ) : (
              <div className="stack">
                <button className="btn primary wide" onClick={() => setAuthMode("signup")}>
                  Create an account
                </button>
                <button className="btn soft wide" onClick={() => setAuthMode("signin")}>
                  Sign in
                </button>
              </div>
            )}
            <div className="guest">
              <button className="btn link" onClick={() => onDone(name.trim() || null)}>
                Continue as guest
              </button>
              <p className="tiny muted">Guests get a general mix instead of picks made for them.</p>
            </div>
          </>
        )}
      </div>

      <ol className="dots" aria-hidden="true">
        {(["welcome", "name", "guide", "interests", "account"] as Step[]).map((s) => (
          <li key={s} className={s === step || (s === "welcome" && step === "returning") ? "on" : ""} />
        ))}
      </ol>
    </div>
  );
}
