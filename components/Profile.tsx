"use client";

import { useCallback, useEffect, useState } from "react";
import { getProfile, getSettings, getTopics, saveInterests, saveName, saveSettings } from "@/app/actions";
import { getUserId, resetUserId, setStoredName } from "@/lib/clientId";
import { getSupabaseBrowser } from "@/lib/supabase/browser";
import type { ProfileData, PublicTopic, UserSettings } from "@/lib/types";
import AuthForm from "./AuthForm";
import { CloseIcon, PencilIcon } from "./icons";
import InterestPicker from "./InterestPicker";

// The profile sheet: who you are, simple stats (accuracy, best topics, favorite
// topics), two feed knobs, change interests, and the account. Everything comes
// from the DB via getProfile — the feed itself never shows stats.

type Props = {
  entry: "main" | "signin";
  name: string | null;
  onClose: () => void;
  onNameChange: (name: string) => void;
  onAccountChange: () => void; // signed in / out → the feed restarts under the new id
};

type View = "main" | "interests" | "auth";

const DIFFICULTY = [
  { label: "Relaxed", value: 0.8 },
  { label: "Balanced", value: 0.7 },
  { label: "Tough", value: 0.6 },
];
const VARIETY = [
  { label: "Focused", value: 0.03 },
  { label: "Balanced", value: 0.1 },
  { label: "Adventurous", value: 0.3 },
];

function nearest(options: { value: number }[], v: number) {
  return options.reduce((best, o) => (Math.abs(o.value - v) < Math.abs(best.value - v) ? o : best)).value;
}

export default function Profile({ entry, name, onClose, onNameChange, onAccountChange }: Props) {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [view, setView] = useState<View>(entry === "signin" ? "auth" : "main");
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(name ?? "");
  const [topics, setTopics] = useState<PublicTopic[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const id = getUserId();
    const [p, s] = await Promise.all([getProfile(id), getSettings(id)]);
    if (p.ok) setProfile(p.profile);
    else setError(p.error);
    if (s.ok) setSettings(s.settings);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function commitName(e: React.FormEvent) {
    e.preventDefault();
    const clean = nameDraft.replace(/\s+/g, " ").trim();
    if (!clean) return;
    const res = await saveName(getUserId(), clean);
    if (res.ok) {
      setStoredName(res.name);
      onNameChange(res.name);
      setProfile((p) => (p ? { ...p, name: res.name } : p));
    }
    setEditingName(false);
  }

  async function updateSettings(change: Partial<UserSettings>) {
    if (!settings) return;
    const next = { ...settings, ...change };
    setSettings(next);
    const res = await saveSettings(getUserId(), next);
    if (res.ok) setSettings(res.settings);
  }

  async function openInterests() {
    setView("interests");
    setPicked([]);
    if (!topics) setTopics(await getTopics());
  }

  async function commitInterests() {
    if (picked.length === 0) {
      setView("main");
      return;
    }
    setSaving(true);
    await saveInterests(getUserId(), picked);
    setSaving(false);
    setView("main");
    load();
  }

  async function signOut() {
    await getSupabaseBrowser()?.auth.signOut();
    const fresh = resetUserId();
    if (name) await saveName(fresh, name);
    onAccountChange();
    load();
  }

  const displayName = profile?.name ?? name ?? "You";
  const initial = displayName.trim().charAt(0).toUpperCase() || "?";
  const lifetime = profile?.lifetime;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <section className="sheet profile" role="dialog" aria-label="Your profile" onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          {view !== "main" ? (
            <button className="btn link small" onClick={() => setView("main")}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button className="icon-btn" aria-label="Close profile" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        {view === "interests" && (
          <div className="stack center">
            <h2>Add interests</h2>
            <p className="muted">Pick anything you want to see more of.</p>
            <InterestPicker topics={topics} selected={picked} onChange={setPicked} />
            <button className="btn primary wide" onClick={commitInterests} disabled={saving}>
              {picked.length > 0 ? "Save" : "Done"}
            </button>
          </div>
        )}

        {view === "auth" && (
          <div className="stack center">
            <h2>Save your progress</h2>
            <p className="muted">Sign in to keep your topics, difficulty, and progress with you on any device.</p>
            <AuthForm
              initialMode={entry === "signin" ? "signin" : "signup"}
              onSignedIn={({ name: n }) => {
                if (n) onNameChange(n);
                onAccountChange();
                setView("main");
                load();
              }}
            />
          </div>
        )}

        {view === "main" && (
          <div className="profile-body">
            <div className="who">
              <div className="avatar big" aria-hidden="true">
                {initial}
              </div>
              {editingName ? (
                <form onSubmit={commitName} className="name-edit">
                  <input
                    className="field"
                    autoFocus
                    maxLength={24}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onBlur={commitName}
                  />
                </form>
              ) : (
                <button className="name-btn" onClick={() => setEditingName(true)}>
                  <h2>{displayName}</h2>
                  <PencilIcon className="pencil" />
                </button>
              )}
              <p className="muted small">{profile ? (profile.isGuest ? "Playing as a guest" : profile.email) : " "}</p>
            </div>

            {error && <p className="auth-msg error">{error}</p>}

            <div className="stats">
              <div>
                <b>{lifetime && lifetime.answered > 0 ? `${Math.round(lifetime.accuracy * 100)}%` : "—"}</b>
                <span>accuracy</span>
              </div>
              <div>
                <b>{lifetime?.answered ?? "—"}</b>
                <span>answered</span>
              </div>
              <div>
                <b>{lifetime?.correct ?? "—"}</b>
                <span>correct</span>
              </div>
            </div>

            <section className="block">
              <h3>Best topics</h3>
              {profile && profile.bestTopics.length > 0 ? (
                <ul className="bars">
                  {profile.bestTopics.map((t) => (
                    <li key={t.topicId}>
                      <span className="bar-label">{t.label}</span>
                      <span className="bar">
                        <i style={{ width: `${Math.round(t.accuracy * 100)}%` }} />
                      </span>
                      <span className="bar-value">{Math.round(t.accuracy * 100)}%</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Answer a few more and we’ll show where you shine.</p>
              )}
            </section>

            <section className="block">
              <h3>Favorite topics</h3>
              {profile && profile.favoriteTopics.length > 0 ? (
                <div className="chips static">
                  {profile.favoriteTopics.map((t) => (
                    <span key={t.topicId} className="chip on">
                      {t.label}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="muted small">Your favorites will show up as you play.</p>
              )}
              <button className="btn soft wide" onClick={openInterests}>
                Change interests
              </button>
            </section>

            {settings && (
              <section className="block">
                <h3>Your feed</h3>
                <Segmented
                  label="Difficulty"
                  options={DIFFICULTY}
                  value={nearest(DIFFICULTY, settings.targetP)}
                  onChange={(v) => updateSettings({ targetP: v })}
                />
                {profile && !profile.isGuest && (
                  <Segmented
                    label="Variety"
                    options={VARIETY}
                    value={nearest(VARIETY, settings.exploreLevel)}
                    onChange={(v) => updateSettings({ exploreLevel: v })}
                  />
                )}
              </section>
            )}

            <section className="block account">
              {profile?.isGuest ? (
                <>
                  <h3>Trivia picked for you</h3>
                  <p className="muted small">
                    Guests get a general topic mix. Sign in to personalize your feed and keep your topics and difficulty across devices.
                  </p>
                  <button className="btn primary wide" onClick={() => setView("auth")}>
                    Create account or sign in
                  </button>
                </>
              ) : profile ? (
                <button className="btn link" onClick={signOut}>
                  Sign out
                </button>
              ) : null}
            </section>
            <a className="muted small" href="/question-credits" target="_blank" rel="noreferrer">
              Question sources and credits
            </a>
          </div>
        )}
      </section>
    </div>
  );
}

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { label: string; value: number }[];
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="seg-row">
      <span className="seg-label">{label}</span>
      <div className="seg" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.label}
            role="radio"
            aria-checked={o.value === value}
            className={o.value === value ? "on" : ""}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
