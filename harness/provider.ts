// promptfoo custom provider: asks the target and returns the score as the output (the assertion reads it).
import { runCase } from "./run-case.ts";
import { targetFromEnv } from "./target.ts";
import type { TestCase } from "./types.ts";

export default class DocQaProvider {
  id = () => "doc-qa-target";
  async callApi(_prompt: string, ctx: { vars: { case: string } }): Promise<{ output: string; error?: string }> {
    const c = JSON.parse(ctx.vars.case) as TestCase;
    const { score, response } = await runCase(targetFromEnv(), c);
    return { output: JSON.stringify({ score, response }) };
  }
}
