"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { beginFeed, reportQuestion, submitInteraction } from "@/app/actions";
import { checkAnswer } from "@/lib/answer";
import { getSessionId, getUserId } from "@/lib/clientId";
import type { FeedCard, Outcome, ReportReason } from "@/lib/types";
import { ArrowIcon, CheckIcon, ChevronUpIcon, CloseIcon } from "./icons";
import QuestionCard from "./QuestionCard";

// The vertical trivia feed.
//
// • Cards move under a press-drag (touch or mouse) and snap on release; swipe UP
//   for the next card, DOWN to look back. Desktop: ↓/↑ (or PageDown/PageUp),
//   Enter for "next" once a card is done, and the scroll wheel.
// • On phones the card and answer dock fit the area above the keyboard.
// • 30 seconds per card, unlimited guesses inside that window, a "reveal answer"
//   escape hatch. When a card is done the fact appears and the player scrolls on
//   themselves — nothing auto-advances.
// • One card of lookahead is always preloaded: leaving a card records it via
//   next_question(), whose reply becomes the new lookahead.

export type ResultKind = "correct" | "correct_retry" | "wrong" | "miss" | "skip";

const TIME_LIMIT_MS = 30_000;
const SWIPE_THRESHOLD = 70;
const FLICK_VELOCITY = 0.45; // px/ms
const DRAG_START = 8;
const RUBBER = 0.3;
const WHEEL_THRESHOLD = 60;
const WHEEL_COOLDOWN_MS = 650;

type Slot = {
  card: FeedCard;
  done: boolean;
  outcome: Outcome | null; // null + done = skipped
  attempts: number;
  wrong: string[];
  liked: boolean;
  reported: boolean;
  recorded: boolean;
  firstShownAt: number | null;
};

type Props = {
  paused: boolean; // profile sheet open: freeze timer + input + navigation
  onResult: (kind: ResultKind) => void;
  onMove: (delta: 1 | -1) => void;
};

const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: "should_count", label: "My answer should have counted" },
  { id: "wrong_answer", label: "The answer is wrong" },
  { id: "unclear", label: "The question is unclear" },
  { id: "offensive", label: "It's offensive" },
  { id: "other", label: "Something else" },
];

function makeSlot(card: FeedCard): Slot {
  return {
    card,
    done: false,
    outcome: null,
    attempts: 0,
    wrong: [],
    liked: false,
    reported: false,
    recorded: false,
    firstShownAt: null,
  };
}

export default function Feed({ paused, onResult, onMove }: Props) {
  const [slots, setSlots] = useState<Slot[]>([]);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [vh, setVh] = useState(800);
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "wrong" | "close"; n: number } | null>(null);
  const [timeLeft, setTimeLeft] = useState(TIME_LIMIT_MS);
  const [visible, setVisible] = useState(true);
  const [isTouch, setIsTouch] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [heartPop, setHeartPop] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);

  const slotsRef = useRef(slots);
  const indexRef = useRef(index);
  slotsRef.current = slots;
  indexRef.current = index;

  const feedRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const elapsedRef = useRef<number[]>([]);
  const pointer = useRef<{ id: number; startY: number; lastY: number; lastT: number; v: number; dragging: boolean } | null>(null);
  const lastTap = useRef(0);
  const wheel = useRef({ acc: 0, until: 0, timer: 0 as unknown as ReturnType<typeof setTimeout> });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const current = slots[index] as Slot | undefined;

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const patch = useCallback((i: number, change: Partial<Slot>) => {
    setSlots((prev) => prev.map((s, k) => (k === i ? { ...s, ...change } : s)));
    slotsRef.current = slotsRef.current.map((s, k) => (k === i ? { ...s, ...change } : s));
  }, []);

  // --- boot: first card + one lookahead ---------------------------------------
  const boot = useCallback(async () => {
    setStatus("loading");
    const userId = getUserId();
    const sessionId = getSessionId();
    const first = await beginFeed(userId, sessionId);
    if (!first.ok) {
      setStatus("error");
      return;
    }
    const second = await beginFeed(userId, sessionId, [first.card.question.id]);
    const next = [makeSlot(first.card)];
    if (second.ok) next.push(makeSlot(second.card));
    slotsRef.current = next;
    setSlots(next);
    setIndex(0);
    setStatus("ready");
  }, []);

  // Boot exactly once per mount (React dev double-invokes effects; a second boot
  // would log extra impressions and swap in cards the timer never started on).
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    boot();
  }, [boot]);

  // --- environment -------------------------------------------------------------
  useEffect(() => {
    const touch = window.matchMedia("(pointer: coarse)").matches;
    setIsTouch(touch);
    const readVh = () => setVh(window.innerHeight);
    readVh();
    const onVis = () => setVisible(document.visibilityState === "visible");
    window.addEventListener("resize", readVh);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("resize", readVh);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Mobile keyboards can pan the visual viewport independently of the fixed page.
  // Follow that offset through dismissal, including when a correct answer blurs the field.
  useEffect(() => {
    const feed = feedRef.current;
    const app = feed?.closest<HTMLElement>(".app");
    const stage = feed?.querySelector<HTMLElement>(".stage");
    if (!feed || !app || !stage || paused || reportOpen || !window.matchMedia("(any-pointer: coarse)").matches) return;

    const viewport = window.visualViewport;
    let restingHeight = window.innerHeight;
    let layoutWidth = window.innerWidth;
    let cardTop = stage.offsetTop;
    let fitting = false;
    let frame = 0;

    const reset = () => {
      feed.removeAttribute("data-answer-viewport");
      feed.style.removeProperty("--answer-height");
      feed.style.removeProperty("--answer-card-top");
      app.style.removeProperty("--answer-pan");
      fitting = false;
    };
    const measure = () => {
      const height = viewport?.height ?? window.innerHeight;
      const top = Math.max(0, viewport?.offsetTop ?? 0);
      if (layoutWidth !== window.innerWidth) {
        reset();
        cardTop = stage.offsetTop;
        layoutWidth = window.innerWidth;
        restingHeight = window.innerHeight;
      }
      const focused = inputRef.current !== null && document.activeElement === inputRef.current;
      const occluded = Math.max(restingHeight, window.innerHeight) - height > 64 || top > 0;
      if ((!focused && !fitting) || !occluded || (viewport && Math.abs(viewport.scale - 1) > 0.01)) {
        if (fitting) reset();
        if (!focused) {
          cardTop = stage.offsetTop;
          restingHeight = window.innerHeight;
        }
        return;
      }
      fitting = true;
      feed.setAttribute("data-answer-viewport", "");
      feed.style.setProperty("--answer-card-top", `${cardTop}px`);
      feed.style.setProperty("--answer-height", `${height}px`);
      app.style.setProperty("--answer-pan", `translateY(${top}px)`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    feed.addEventListener("focusin", schedule);
    feed.addEventListener("focusout", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      feed.removeEventListener("focusin", schedule);
      feed.removeEventListener("focusout", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      reset();
    };
  }, [paused, reportOpen]);

  // --- per-card setup when the active card changes -------------------------------
  useEffect(() => {
    const s = slotsRef.current[index];
    if (!s) return;
    if (s.firstShownAt === null) patch(index, { firstShownAt: Date.now() });
    setDraft("");
    setFeedback(null);
    setTimeLeft(TIME_LIMIT_MS - (elapsedRef.current[index] ?? 0));
    if (!s.done && !isTouch && !paused) inputRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, status, slots[index]?.card.impressionId]);

  // Desktop: keep the input focused while playing (so typing just works).
  useEffect(() => {
    if (!paused && !isTouch && current && !current.done) inputRef.current?.focus({ preventScroll: true });
  }, [paused, isTouch, current]);

  // Replay the "nope" shake on every wrong guess without remounting the input
  // (remounting would drop focus and close the phone keyboard).
  useEffect(() => {
    const el = inputRef.current;
    if (!el || !feedback) return;
    el.classList.remove("shake");
    void el.offsetWidth;
    el.classList.add("shake");
  }, [feedback]);

  // --- finishing a card ------------------------------------------------------------
  const finish = useCallback(
    (i: number, outcome: Outcome) => {
      const s = slotsRef.current[i];
      if (!s || s.done) return;
      patch(i, { done: true, outcome });
      if (outcome === "correct") onResult(s.attempts <= 1 ? "correct" : "correct_retry");
      else onResult("miss");
      if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur(); // drop the keyboard to show the fact
    },
    [onResult, patch],
  );

  // --- the 30s timer (pauses when hidden or the profile is open) --------------------
  const timerOn = status === "ready" && !!current && !current.done && !paused && visible;
  useEffect(() => {
    if (!timerOn) return;
    const i = index;
    const base = elapsedRef.current[i] ?? 0;
    const start = performance.now();
    const tick = () => {
      const e = base + (performance.now() - start);
      setTimeLeft(Math.max(0, TIME_LIMIT_MS - e));
      if (e >= TIME_LIMIT_MS) {
        elapsedRef.current[i] = TIME_LIMIT_MS;
        finish(i, "timeout");
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => {
      clearInterval(id);
      elapsedRef.current[i] = Math.min(TIME_LIMIT_MS, base + (performance.now() - start));
    };
  }, [timerOn, index, finish]);

  // --- guessing -----------------------------------------------------------------------
  function submitGuess() {
    const i = indexRef.current;
    const s = slotsRef.current[i];
    if (!s || s.done || paused) return;
    const guess = draft.trim();
    if (!guess) return;
    const verdict = checkAnswer(guess, s.card.question.answer, s.card.question.aliases);
    const attempts = s.attempts + 1;
    if (verdict === "correct") {
      patch(i, { attempts });
      slotsRef.current[i] = { ...slotsRef.current[i], attempts };
      finish(i, "correct");
      setFeedback(null);
      return;
    }
    patch(i, { attempts, wrong: [...s.wrong, guess].slice(-3) });
    onResult("wrong");
    setFeedback((f) => ({ kind: verdict === "close" ? "close" : "wrong", n: (f?.n ?? 0) + 1 }));
    requestAnimationFrame(() => inputRef.current?.select());
  }

  function reveal() {
    const i = indexRef.current;
    if (slotsRef.current[i]?.done) return;
    finish(i, "revealed");
  }

  // --- recording + navigation ------------------------------------------------------------
  const record = useCallback(
    async (i: number) => {
      const s = slotsRef.current[i];
      if (!s || s.recorded) return;
      patch(i, { recorded: true });
      const excludeIds = slotsRef.current.slice(i + 1).map((x) => x.card.question.id);
      const res = await submitInteraction({
        userId: getUserId(),
        sessionId: getSessionId(),
        questionId: s.card.question.id,
        impressionId: s.card.impressionId,
        outcome: s.outcome,
        attempts: s.attempts,
        liked: s.liked,
        responseTimeMs: Math.max(0, Date.now() - (s.firstShownAt ?? Date.now())),
        excludeIds,
      });
      if (res.ok) {
        setSlots((prev) => {
          if (prev.some((x) => x.card.question.id === res.card.question.id)) return prev;
          const next = [...prev, makeSlot(res.card)];
          slotsRef.current = next;
          return next;
        });
      } else {
        patch(i, { recorded: false });
        showToast("Couldn’t reach Rusty Trivia — try that swipe again.");
      }
    },
    [patch, showToast],
  );

  const goNext = useCallback(() => {
    const i = indexRef.current;
    const s = slotsRef.current[i];
    if (!s) return false;
    if (i + 1 >= slotsRef.current.length) {
      if (!s.recorded) void record(i);
      showToast("Loading the next one…");
      return false;
    }
    if (!s.done) {
      const outcome: Outcome | null = s.attempts > 0 ? "gave_up" : null;
      patch(i, { done: true, outcome });
      onResult(outcome ? "miss" : "skip");
    }
    void record(i);
    setIndex(i + 1);
    onMove(1);
    return true;
  }, [onMove, onResult, patch, record, showToast]);

  const goPrev = useCallback(() => {
    const i = indexRef.current;
    if (i <= 0) return false;
    setIndex(i - 1);
    onMove(-1);
    return true;
  }, [onMove]);

  // --- keyboard (desktop) -------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused || reportOpen || status !== "ready") return;
      // The answer box already handled this key (e.g. Enter that just finished the
      // card — React has re-rendered by now, so don't let it also count as "next").
      if (e.defaultPrevented) return;
      const inInput = e.target === inputRef.current;
      const s = slotsRef.current[indexRef.current];
      if (e.altKey && e.code === "KeyL" && s) {
        e.preventDefault();
        toggleLike(indexRef.current);
      } else if (e.altKey && e.code === "KeyR" && s && !s.done) {
        e.preventDefault();
        reveal();
      } else if (e.shiftKey && e.code === "Enter" && s && !s.done) {
        e.preventDefault();
        reveal();
      } else if (!inInput && !e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyL" && s?.done) {
        e.preventDefault();
        if (!s.liked) toggleLike(indexRef.current);
      } else if (e.key === "ArrowDown" || e.key === "PageDown") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowUp" || e.key === "PageUp") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "Enter" && !inInput && s?.done) {
        e.preventDefault();
        goNext();
      } else if (!inInput && s && !s.done && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev, paused, reportOpen, status]);

  // --- wheel / trackpad (desktop) --------------------------------------------------------------
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (paused || reportOpen || e.ctrlKey) return;
      const w = wheel.current;
      clearTimeout(w.timer);
      w.timer = setTimeout(() => (w.acc = 0), 180);
      if (performance.now() < w.until) return;
      w.acc += e.deltaY;
      if (Math.abs(w.acc) < WHEEL_THRESHOLD) return;
      const moved = w.acc > 0 ? goNext() : goPrev();
      w.acc = 0;
      if (moved) w.until = performance.now() + WHEEL_COOLDOWN_MS;
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [goNext, goPrev, paused, reportOpen]);

  // --- drag gestures -----------------------------------------------------------------------------
  function onPointerDown(e: React.PointerEvent) {
    if (paused || reportOpen || status !== "ready") return;
    if ((e.target as HTMLElement).closest("input, button, a, textarea, [data-nodrag]")) return;
    const body = (e.target as HTMLElement).closest<HTMLElement>(".card-body");
    if (feedRef.current?.hasAttribute("data-answer-viewport") && body && body.scrollHeight > body.clientHeight + 1) return;
    pointer.current = { id: e.pointerId, startY: e.clientY, lastY: e.clientY, lastT: performance.now(), v: 0, dragging: false };
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = pointer.current;
    if (!p || p.id !== e.pointerId) return;
    const now = performance.now();
    const dt = Math.max(1, now - p.lastT);
    p.v = 0.8 * ((e.clientY - p.lastY) / dt) + 0.2 * p.v;
    p.lastY = e.clientY;
    p.lastT = now;
    let dy = e.clientY - p.startY;
    if (!p.dragging) {
      if (Math.abs(dy) < DRAG_START) return;
      p.dragging = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const atStart = indexRef.current === 0 && dy > 0;
    const atEnd = indexRef.current >= slotsRef.current.length - 1 && dy < 0;
    if (atStart || atEnd) dy *= RUBBER;
    setDragY(dy);
  }

  function onPointerUp(e: React.PointerEvent) {
    const p = pointer.current;
    pointer.current = null;
    if (!p || p.id !== e.pointerId || !p.dragging) return;
    const dy = e.clientY - p.startY;
    setDragging(false);
    setDragY(0);
    if (dy < -SWIPE_THRESHOLD || p.v < -FLICK_VELOCITY) goNext();
    else if (dy > SWIPE_THRESHOLD || p.v > FLICK_VELOCITY) goPrev();
  }

  // --- likes / taps / reports ----------------------------------------------------------------------
  function toggleLike(i: number) {
    const s = slotsRef.current[i];
    if (s) patch(i, { liked: !s.liked });
  }

  function onCardTap() {
    const now = Date.now();
    const i = indexRef.current;
    const s = slotsRef.current[i];
    if (!s) return;
    if (now - lastTap.current < 320) {
      lastTap.current = 0;
      if (!s.liked) patch(i, { liked: true });
      setHeartPop((n) => n + 1);
      return;
    }
    lastTap.current = now;
    if (!s.done) inputRef.current?.focus({ preventScroll: true });
  }

  async function sendReport(reason: ReportReason) {
    const i = indexRef.current;
    const s = slotsRef.current[i];
    setReportOpen(false);
    if (!s) return;
    patch(i, { reported: true });
    const res = await reportQuestion({
      questionId: s.card.question.id,
      userId: getUserId(),
      sessionId: getSessionId(),
      reason,
      guesses: s.wrong,
    });
    showToast(res.ok ? "Thanks — we’ll take a look." : "Couldn’t send that report.");
  }

  // --- render -------------------------------------------------------------------------------------------
  const secondsLeft = Math.ceil(timeLeft / 1000);
  const dockFade = 1 - Math.min(0.9, Math.abs(dragY) / 150);

  return (
    <div
      ref={feedRef}
      className={`feed ${dragging ? "dragging" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="stage">
        {status === "loading" && (
          <div className="slide">
            <article className="card skeleton">
              <p className="muted center">Finding your first question…</p>
            </article>
          </div>
        )}
        {status === "error" && (
          <div className="slide">
            <article className="card skeleton">
              <p className="center">Can’t reach Rusty Trivia right now.</p>
              <button className="btn primary" onClick={boot}>
                Try again
              </button>
            </article>
          </div>
        )}
        {status === "ready" &&
          slots.map((s, i) => {
            if (Math.abs(i - index) > 1) return null;
            const offset = (i - index) * vh + dragY;
            return (
              <div
                key={s.card.impressionId}
                className="slide"
                style={{ transform: `translate3d(0, ${offset}px, 0)` }}
                aria-hidden={i !== index}
              >
                <QuestionCard
                  q={s.card.question}
                  done={s.done}
                  outcome={s.outcome}
                  liked={s.liked}
                  timeLeftFrac={i === index && !s.done ? timeLeft / TIME_LIMIT_MS : null}
                  secondsLeft={i === index && !s.done ? secondsLeft : null}
                  heartPop={i === index ? heartPop : 0}
                  onLike={() => toggleLike(i)}
                  onMenu={() => setReportOpen(true)}
                  onTap={onCardTap}
                />
              </div>
            );
          })}
      </div>

      {status === "ready" && current && (
        <div className="dock" style={{ opacity: dockFade }}>
          {!current.done ? (
            <>
              <form
                className={`answer ${feedback ? `fb-${feedback.kind}` : ""}`}
                onSubmit={(e) => {
                  e.preventDefault();
                  submitGuess();
                }}
              >
                <input
                  ref={inputRef}
                  className="answer-input"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (e.shiftKey) reveal();
                      else submitGuess();
                    }
                  }}
                  placeholder="Type your answer"
                  aria-label="Your answer"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={60}
                  disabled={paused}
                />
                <button
                  type="submit"
                  className="go"
                  aria-label="Guess"
                  disabled={!draft.trim() || paused}
                  onPointerDown={(e) => {
                    // A tap on Guess should keep the keyboard available for a retry.
                    if (document.activeElement === inputRef.current) e.preventDefault();
                  }}
                >
                  <ArrowIcon />
                </button>
              </form>
              <div className="under">
                {feedback ? (
                  <span className={`fb ${feedback.kind}`} role="status">
                    {feedback.kind === "close" ? "So close — check the spelling" : "Not quite — try again"}
                  </span>
                ) : (
                  <span className="hint">{isTouch ? "Unlimited guesses for 30 seconds" : "Enter guess · Alt+R / Shift+Enter reveal · ↓ skip · Alt+L like"}</span>
                )}
                <button type="button" className="reveal" onClick={reveal}>
                  Reveal answer
                </button>
              </div>
              {current.wrong.length > 0 && (
                <div className="tries" aria-label="Your guesses">
                  {current.wrong.map((w, k) => (
                    <s key={k}>{w}</s>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Result slot={current} isTouch={isTouch} />
          )}
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {reportOpen && current && (
        <div className="sheet-backdrop" data-nodrag onClick={() => setReportOpen(false)}>
          <section className="sheet small" role="dialog" aria-label="Report this question" onClick={(e) => e.stopPropagation()}>
            <header className="sheet-head">
              <h3>What’s wrong with this one?</h3>
              <button className="icon-btn" aria-label="Close" onClick={() => setReportOpen(false)}>
                <CloseIcon />
              </button>
            </header>
            <div className="stack">
              {REPORT_REASONS.map((r) => (
                <button key={r.id} className="btn soft wide" onClick={() => sendReport(r.id)} disabled={current.reported}>
                  {r.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function Result({ slot, isTouch }: { slot: Slot; isTouch: boolean }) {
  const q = slot.card.question;
  const correct = slot.outcome === "correct";
  const label =
    slot.outcome === "timeout"
      ? "Time’s up — it was"
      : slot.outcome === null
        ? "Skipped — it was"
        : "The answer was";
  return (
    <div className="result-wrap">
      <div className={`result ${correct ? "good" : "miss"}`}>
        {correct ? (
          <>
            <CheckIcon className="result-icon" />
            <span>{q.answer}</span>
          </>
        ) : (
          <>
            <span className="result-label">{label}</span>
            <span>{q.answer}</span>
          </>
        )}
      </div>
      <div className="fact">
        <span className="fact-label">{correct ? "Nice! Did you know?" : "Did you know?"}</span>
        <p>{q.fact}</p>
      </div>
      <div className="next-hint">
        {isTouch ? (
          <>
            <ChevronUpIcon className="bob" /> Swipe up for the next one
          </>
        ) : (
          <>Enter next · L like · ↑ back</>
        )}
      </div>
    </div>
  );
}
