// Node-only folder source for the ingestion command and the unit tests. Kept apart so the Worker bundle never imports node:fs.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { FolderSource } from "./ingest.ts";

export function nodeFolderSource(dir: string): FolderSource {
  return {
    pdfNames: async () => readdirSync(dir).filter((n) => n.toLowerCase().endsWith(".pdf")),
    bytes: async (name) => new Uint8Array(readFileSync(join(dir, name))),
    manifest: async () => (existsSync(join(dir, "manifest.json")) ? JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) : null),
  };
}
