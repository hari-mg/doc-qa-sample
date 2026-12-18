// Asks one question, scores it, and never throws: a target failure becomes a failed run with the reason.
import { loadCorpus } from "./corpus.ts";
import { failedRun, pausedRun, scoreRun, type RunScore } from "./scoring.ts";
import { TargetPaused, type Target } from "./target.ts";
import type { AskResponse, TestCase } from "./types.ts";

let pagesPromise: ReturnType<typeof loadCorpus> | undefined;
export const corpusPages = async () => (pagesPromise ??= loadCorpus()).then((c) => c.pages);

export async function runCase(target: Target, c: TestCase): Promise<{ score: RunScore; response: AskResponse | null }> {
  try {
    const response = await target.ask(c.question);
    const log = await target.log(response.request_id);
    return { score: scoreRun(c, response, await corpusPages(), log), response };
  } catch (e) {
    if (e instanceof TargetPaused) return { score: pausedRun(c, e.message), response: null };
    return { score: failedRun(c, e instanceof Error ? e.message : String(e)), response: null };
  }
}
