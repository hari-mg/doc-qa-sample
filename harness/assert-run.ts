// promptfoo assertion: a run passes when the score says so.
import type { RunScore } from "./scoring.ts";

export default function assertRun(output: string): { pass: boolean; score: number; reason: string } {
  const { score } = JSON.parse(output) as { score: RunScore };
  return { pass: score.pass, score: score.pass ? 1 : 0, reason: score.error ?? (score.pass ? "ok" : `answer ${score.correct_answer}, source ${score.correct_source}, status ${score.correct_status}${score.missing_facts.length ? `, missing ${score.missing_facts.join(" | ")}` : ""}`) };
}
