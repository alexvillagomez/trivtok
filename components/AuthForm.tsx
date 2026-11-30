"use client";

import { useState } from "react";
import { linkAccount, saveName } from "@/app/actions";
import { getStoredName, getUserId, setStoredName, setUserId } from "@/lib/clientId";
import { getSupabaseBrowser } from "@/lib/supabase/browser";

// Email + password sign-up / sign-in (Supabase Auth). On success the anonymous
// id is linked to the account server-side (linkAccount verifies the token), and
// the canonical id it returns becomes this device's id — so everything played
// as a guest carries over.

type Mode = "signup" | "signin";

type Props = {
  initialMode: Mode;
  onSignedIn: (result: { userId: string; name: string | null }) => void;
};

export default function AuthForm({ initialMode, onSignedIn }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const supabase = getSupabaseBrowser();
  if (!supabase) {
    return <p className="muted center">Accounts aren’t available right now — you can keep playing as a guest.</p>;
  }

  async function finish(accessToken: string) {
    const anonId = getUserId();
    const linked = await linkAccount(anonId, accessToken);
    if (!linked.ok) {
      setMessage({ kind: "error", text: linked.error });
      return;
    }
    setUserId(linked.userId);
    let name = linked.name;
    const localName = getStoredName();
    if (!name && localName) {
      const saved = await saveName(linked.userId, localName);
      if (saved.ok) name = saved.name;
    }
    if (name) setStoredName(name);
    onSignedIn({ userId: linked.userId, name });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !supabase) return;
    setMessage(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setMessage({ kind: "error", text: "That email doesn’t look right." });
      return;
    }
    if (password.length < 6) {
      setMessage({ kind: "error", text: "Passwords need at least 6 characters." });
      return;
    }
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (data.session) await finish(data.session.access_token);
        else setMessage({ kind: "info", text: "Check your email to confirm your account, then sign in here." });
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        if (data.session) await finish(data.session.access_token);
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : "Something went wrong — try again.";
      setMessage({ kind: "error", text });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="auth" onSubmit={submit} noValidate>
      <input
        className="field"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <input
        className="field"
        type="password"
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        placeholder="Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {message && <p className={`auth-msg ${message.kind}`}>{message.text}</p>}
      <button className="btn primary wide" type="submit" disabled={busy}>
        {busy ? "One sec…" : mode === "signup" ? "Create account" : "Sign in"}
      </button>
      <button
        type="button"
        className="btn link"
        onClick={() => {
          setMode(mode === "signup" ? "signin" : "signup");
          setMessage(null);
        }}
      >
        {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
    </form>
  );
}
