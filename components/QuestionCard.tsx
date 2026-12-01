"use client";

import type { Outcome, PublicQuestion } from "@/lib/types";
import { DotsIcon, HeartIcon } from "./icons";

// One card's face: topic, timer, and a self-contained question (with its ___
// blank filled by the answer once the card is done). Purely
// presentational — the Feed owns all state.

type Props = {
  q: PublicQuestion;
  done: boolean;
  outcome: Outcome | null;
  liked: boolean;
  timeLeftFrac: number | null; // 0..1 for the active card, null otherwise
  secondsLeft: number | null;
  heartPop: number; // increments to replay the double-tap heart
  onLike: () => void;
  onMenu: () => void;
  onTap: () => void;
};

export default function QuestionCard({ q, done, outcome, liked, timeLeftFrac, secondsLeft, heartPop, onLike, onMenu, onTap }: Props) {
  const parts = q.question.split(/_{3,}/);
  const filledClass = outcome === "correct" ? "good" : "miss";
  const long = q.question.length + q.context.length > 157;

  return (
    <article className={`card ${long ? "dense" : ""}`} onClick={onTap}>
      <header className="card-top">
        <span className="topic">{q.topicLabel}</span>
        <div className="card-actions">
          <button
            type="button"
            className={`icon-btn ${liked ? "liked" : ""}`}
            aria-label={liked ? "Unlike" : "Like"}
            aria-pressed={liked}
            onClick={(e) => {
              e.stopPropagation();
              onLike();
            }}
          >
            <HeartIcon filled={liked} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="More"
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
          >
            <DotsIcon />
          </button>
        </div>
      </header>

      <div className={`timer ${timeLeftFrac === null ? "off" : ""} ${secondsLeft !== null && secondsLeft <= 5 ? "critical" : secondsLeft !== null && secondsLeft <= 10 ? "low" : ""}`}>
        <i style={{ transform: `scaleX(${timeLeftFrac ?? 0})` }} />
      </div>

      <div className="card-body">
        <p className="question-context">{q.context}</p>
        <p className="question">
          {parts.length > 1 ? (
            <>
              {parts[0]}
              <span className={`blank ${done ? `filled ${filledClass}` : ""}`}>{done ? q.answer : " "}</span>
              {parts.slice(1).join("")}
            </>
          ) : (
            q.question
          )}
        </p>
      </div>

      {heartPop > 0 && (
        <span className="heart-pop" key={heartPop} aria-hidden="true">
          <HeartIcon filled />
        </span>
      )}
    </article>
  );
}
