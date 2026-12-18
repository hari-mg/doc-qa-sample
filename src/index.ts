// The Worker entry: builds the model parts from environment values (SPEC section 8), then hands every request to the app.
import { createInMemoryVectorStore, createVectorizeStore } from "./adapters/index.ts";
import { createApp, type AppEnv, type Deps } from "./app.ts";
import { modelPartsFromEnv } from "./compose.ts";
import { assetsFolderSource, d1PageStore, ingestFolder } from "./ingest.ts";

type Env = AppEnv & Record<string, unknown>;
let ready: Promise<{ fetch(req: Request, env: AppEnv): Promise<Response> }> | undefined;

async function build(env: Env) {
  const bag = env as Record<string, unknown>;
  const store = bag.VECTORIZE ? createVectorizeStore(bag.VECTORIZE as Parameters<typeof createVectorizeStore>[0]) : createInMemoryVectorStore();
  const deps: Deps = { ...modelPartsFromEnv(bag), store, now: () => new Date() };
  if (!bag.VECTORIZE || bag.INGEST_ON_START === "1") {
    // Local development: index the bundled documents once per start. A deployed demo (Vectorize bound) is left alone unless INGEST_ON_START=1
    // is set for one run (`wrangler dev --env production --remote --var INGEST_ON_START:1`): the same ingestion, into the real index and tables.
    if (!env.ASSETS) throw new Error("no ASSETS binding: cannot index the documents for local development");
    const haveChunks = ((await env.DB.prepare("SELECT COUNT(*) AS n FROM chunks").first<{ n: number }>())?.n ?? 0) > 0;
    await ingestFolder("public/docs", { embedder: deps.embedder, store, source: assetsFolderSource(env.ASSETS), pageStore: haveChunks ? undefined : d1PageStore(env.DB) });
  }
  return createApp(deps);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      ready ??= build(env).catch((e) => { ready = undefined; throw e; });
      return await (await ready).fetch(request, env);
    } catch (e) {
      console.error(e);
      return Response.json({ message: "The demo could not start. Try again in a moment." }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
