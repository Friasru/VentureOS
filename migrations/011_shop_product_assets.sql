-- Vector print artwork (assembled from built-in template motifs) and an illustrative mockup from shop design tasks.
CREATE TABLE product_assets (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id),
  artifact_id TEXT NOT NULL REFERENCES artifacts(id),
  venture_id TEXT NOT NULL REFERENCES ventures(id),
  design_path TEXT NOT NULL,
  preview_path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_product_assets_venture ON product_assets(venture_id, created_at);
