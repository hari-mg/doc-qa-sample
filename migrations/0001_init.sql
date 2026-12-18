-- Tables named in SPEC section 10.1: pages and chunks, the answer log, daily counters, hand-offs, test runs.
CREATE TABLE pages (doc_id INTEGER NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (doc_id, page));
CREATE TABLE chunks (id TEXT PRIMARY KEY, doc_id INTEGER NOT NULL, page INTEGER NOT NULL, heading TEXT NOT NULL DEFAULT '', text TEXT NOT NULL);
CREATE TABLE answer_log (
  request_id TEXT PRIMARY KEY, time_utc TEXT NOT NULL, caller TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL,
  sources TEXT NOT NULL, retrieved_chunk_ids TEXT NOT NULL, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
  neurons REAL NOT NULL, model TEXT NOT NULL, latency_ms INTEGER NOT NULL
);
CREATE TABLE daily_counters (day_utc TEXT NOT NULL, bucket TEXT NOT NULL, neurons REAL NOT NULL DEFAULT 0, questions INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day_utc, bucket));
CREATE TABLE visitor_days (day_utc TEXT NOT NULL, visitor_hash TEXT NOT NULL, questions INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day_utc, visitor_hash));
CREATE TABLE hand_offs (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, time_utc TEXT NOT NULL, reason TEXT NOT NULL, conversation TEXT NOT NULL, pages_consulted TEXT NOT NULL);
CREATE TABLE test_runs (id TEXT PRIMARY KEY, time_utc TEXT NOT NULL, git_commit TEXT NOT NULL, model TEXT NOT NULL, judge TEXT NOT NULL, prompt_version TEXT NOT NULL, price_table_date TEXT NOT NULL, dataset_version TEXT NOT NULL, results TEXT NOT NULL);
CREATE TABLE service_state (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_utc TEXT NOT NULL);
