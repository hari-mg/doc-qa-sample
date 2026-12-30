// The Worker entry: builds the model parts from environment values (SPEC section 8), then hands every request to the app.
import { createInMemoryVectorStore, createVectorizeStore } from "./adapters/index.ts";
import { createApp, type AppEnv, type Deps } from "./app.ts";
import { modelPartsFromEnv } from "./compose.ts";
import { embedChunks } from "./documents.ts";
import { assetsFolderSource, d1PageStore, ingestFolder } from "./ingest.ts";
import { purgeExpired } from "./retention.ts";
import type { Chunk } from "./types.ts";

type Env = AppEnv & Record<string, unknown>;
let ready: Promise<ReturnType<typeof createApp>> | undefined;

async function build(env: Env) {
  const bag = env as Record<string, unknown>;
  const store = bag.VECTORIZE ? createVectorizeStore(bag.VECTORIZE as Parameters<typeof createVectorizeStore>[0]) : createInMemoryVectorStore();
  const deps: Deps = { ...modelPartsFromEnv(bag), store, now: () => new Date() };
  if (!bag.VECTORIZE) {
    // Local development keeps its vectors in memory, so they are made again at each start: from the loaded text when there is some, from the bundled documents the first time.
    // A deployed copy (Vectorize bound) is left alone: `npm run ingest` changes what it holds.
    if (!env.ASSETS) throw new Error("no ASSETS binding: cannot index the documents for local development");
    const loaded = (await env.DB.prepare("SELECT id, doc_id, page, heading, text FROM chunks").all<Chunk>()).results;
    if (loaded.length > 0) await embedChunks(loaded, { embedder: deps.embedder, store });
    else await ingestFolder("public/docs", { embedder: deps.embedder, store, source: assetsFolderSource(env.ASSETS), pageStore: d1PageStore(env.DB) });
  }
  return createApp(deps);
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    try {
      ready ??= build(env).catch((e) => { ready = undefined; throw e; });
      return await (await ready).fetch(request, env, ctx);
    } catch (e) {
      console.error(e);
      return Response.json({ message: "The demo could not start. Try again in a moment." }, { status: 500 });
    }
  },
  /** The daily clean-up, for a copy with a timer: "triggers": { "crons": ["17 3 * * *"] } in wrangler.jsonc. The live demo has none; its daily check calls the same clean-up. */
  async scheduled(_event: ScheduledController, env: Env): Promise<void> { await purgeExpired(env.DB, new Date()); },
} satisfies ExportedHandler<Env>;
