import "server-only";

import type { ReportReason } from "../types";
import { sql } from "./client";

// User-submitted question reports (migration 0001). Server-side only.

export type QuestionReport = {
  questionId: string;
  userId: string | null;
  sessionId: string | null;
  reason: ReportReason;
  detail: string | null;
  guesses: string[]; // what the player typed — context for "should have counted" reports
};

/** Record one report. Fails if the question id doesn't exist (FK). */
export async function insertQuestionReport(report: QuestionReport): Promise<void> {
  await sql`
    insert into question_reports (question_id, user_id, session_id, reason, detail, guesses)
    values (
      ${report.questionId},
      ${report.userId},
      ${report.sessionId},
      ${report.reason},
      ${report.detail},
      ${report.guesses}::text[]
    )
  `;
}
