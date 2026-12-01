"use client";

import type { PublicTopic } from "@/lib/types";
import { CheckIcon } from "./icons";

// The topic chips used in onboarding and in "change interests" on the profile.
// Purely presentational: the parent owns the selection and saving.

type Props = {
  topics: PublicTopic[] | null; // null = still loading
  selected: string[];
  onChange: (ids: string[]) => void;
  showCheck?: boolean;
};

export default function InterestPicker({ topics, selected, onChange, showCheck = true }: Props) {
  if (topics === null) {
    return <p className="muted center">Loading topics…</p>;
  }
  if (topics.length === 0) {
    return <p className="muted center">No topics yet — you can pick some later from your profile.</p>;
  }

  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  return (
    <div className="chips" role="group" aria-label="Topics">
      {topics.map((t) => {
        const on = selected.includes(t.id);
        return (
          <button
            key={t.id}
            type="button"
            className={`chip ${on ? "on" : ""}`}
            aria-pressed={on}
            onClick={() => toggle(t.id)}
          >
            {on && showCheck && <CheckIcon className="chip-check" />}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
