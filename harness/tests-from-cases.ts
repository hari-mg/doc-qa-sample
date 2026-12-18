// promptfoo test generator: one test per question; `--repeat 3` makes the three release runs.
import { casesForRun } from "./dataset.ts";

export default function generate(): { description: string; vars: { question: string; case: string } }[] {
  const release = process.env.RELEASE === "1";
  return casesForRun({ release }).map((c) => ({ description: `${c.id} ${c.type}`, vars: { question: c.question, case: JSON.stringify(c) } }));
}
