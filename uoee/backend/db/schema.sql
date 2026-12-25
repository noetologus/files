-- UOEE · эталонная DDL (PostgreSQL 16) из ТЗ §5.
-- Применяется в production; в разработке и тестах схема создаётся из моделей SQLAlchemy
-- с переносимыми типами (JSON/JSON-массивы) — см. docs/adr/ADR-0003-portable-schema.md.
CREATE TABLE IF NOT EXISTS workspace(id uuid PRIMARY KEY, name text NOT NULL, settings jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS source(id uuid PRIMARY KEY, workspace_id uuid REFERENCES workspace,
  filename text, mime text, size bigint, sha256 char(64) NOT NULL, uri text,
  license text, source_version text, import_profile text, adapter_id text,
  adapter_version text, object_key text NOT NULL, imported_at timestamptz NOT NULL,
  UNIQUE(workspace_id, sha256, import_profile));
CREATE TABLE IF NOT EXISTS model(id uuid PRIMARY KEY, workspace_id uuid, source_id uuid REFERENCES source,
  profile text NOT NULL, model_kind text NOT NULL, namespace_iri text,
  label text, elements_count int, relations_count int, created_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS revision(id uuid PRIMARY KEY, model_id uuid REFERENCES model,
  parent_revision_id uuid, rev_no int NOT NULL, content_hash char(64) NOT NULL,
  native_ref text NOT NULL, created_by text, operation_id uuid, created_at timestamptz NOT NULL,
  UNIQUE(model_id, rev_no));
CREATE TABLE IF NOT EXISTS ir_object(internal_uid uuid PRIMARY KEY, revision_id uuid REFERENCES revision,
  canonical_type text NOT NULL, native_type text NOT NULL, native_id text NOT NULL,
  namespace_id uuid, identity_key text NOT NULL, preferred_label text,
  payload jsonb NOT NULL, signature text[] NOT NULL DEFAULT '{}',
  content_hash char(64) NOT NULL, validation_status text NOT NULL DEFAULT 'unknown',
  mapping_status text NOT NULL DEFAULT 'unmapped', role_flags text[] NOT NULL DEFAULT '{}',
  native_payload_ref text, provenance_ref uuid NOT NULL, version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
  UNIQUE(revision_id, identity_key));
CREATE INDEX IF NOT EXISTS ix_ir_object_payload ON ir_object USING gin(payload jsonb_path_ops);
CREATE INDEX IF NOT EXISTS ix_ir_object_rev_type ON ir_object(revision_id, canonical_type);
CREATE TABLE IF NOT EXISTS ir_edge(edge_id uuid PRIMARY KEY, revision_id uuid, kind text NOT NULL,
  src_uid uuid, dst_uid uuid, native_predicate text, interpretation text,
  properties jsonb NOT NULL DEFAULT '{}', provenance_ref uuid NOT NULL);
CREATE INDEX IF NOT EXISTS ix_ir_edge_src ON ir_edge(revision_id, src_uid, kind);
CREATE INDEX IF NOT EXISTS ix_ir_edge_dst ON ir_edge(revision_id, dst_uid, kind);
CREATE TABLE IF NOT EXISTS prov_record(id uuid PRIMARY KEY, revision_id uuid, subject_uid uuid,
  subject_kind text NOT NULL, source_id uuid, native_locator text, operation_id uuid,
  agent text, actor text, ts timestamptz NOT NULL, prev_hash char(64), entry_hash char(64) NOT NULL);
CREATE TABLE IF NOT EXISTS prov_statement(id uuid PRIMARY KEY, prov_id uuid REFERENCES prov_record,
  subject text NOT NULL, predicate text NOT NULL, object text NOT NULL,
  graph text, native_locator text);
CREATE TABLE IF NOT EXISTS operation(id uuid PRIMARY KEY, workspace_id uuid, kind text NOT NULL,
  state text NOT NULL, params jsonb NOT NULL, input_revisions jsonb NOT NULL,
  params_hash char(64) NOT NULL, result jsonb, diagnostics jsonb,
  preview_hash char(64), applied_hash char(64), reversible bool NOT NULL,
  created_at timestamptz NOT NULL, applied_at timestamptz, actor text);
CREATE TABLE IF NOT EXISTS changeset(id uuid PRIMARY KEY, operation_id uuid, revision_id uuid,
  change_type text NOT NULL, target_uid uuid, before jsonb, after jsonb, ordinal int NOT NULL);
CREATE TABLE IF NOT EXISTS module_artifact(id uuid PRIMARY KEY, workspace_id uuid, revision_id uuid,
  source_revision_id uuid, manifest jsonb NOT NULL, deps jsonb NOT NULL,
  extraction_rules jsonb NOT NULL, guarantee_level text NOT NULL,
  content_hash char(64) NOT NULL, checks jsonb NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS mapping(id uuid PRIMARY KEY, workspace_id uuid, src_uid uuid, dst_uid uuid,
  mapping_type text NOT NULL, confidence numeric(4,3), evidence jsonb NOT NULL,
  counter_evidence jsonb NOT NULL, algorithm text, human_decision text,
  status text NOT NULL, version int NOT NULL, created_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS validation_run(id uuid PRIMARY KEY, revision_id uuid, level text NOT NULL,
  mechanism text NOT NULL, engine text NOT NULL, profile text, status text NOT NULL,
  report jsonb NOT NULL, started_at timestamptz, finished_at timestamptz);
CREATE TABLE IF NOT EXISTS test_case(id uuid PRIMARY KEY, workspace_id uuid, kind text NOT NULL,
  input jsonb NOT NULL, expected jsonb NOT NULL, actual jsonb, status text,
  diagnostics jsonb, revision_id uuid, executed_at timestamptz);
CREATE TABLE IF NOT EXISTS control_query(id uuid PRIMARY KEY, workspace_id uuid, label text NOT NULL,
  language text NOT NULL, body text NOT NULL, expected_bindings jsonb);
CREATE TABLE IF NOT EXISTS ai_task(id uuid PRIMARY KEY, workspace_id uuid, goal text, context jsonb,
  input_objects jsonb, sources jsonb, model_id text, model_version text, algorithm text,
  result jsonb, confidence numeric(4,3), evidence jsonb, checks jsonb,
  cost_usd numeric(10,4), duration_ms int, changes jsonb, approval_status text NOT NULL);
CREATE TABLE IF NOT EXISTS ai_ledger(id uuid PRIMARY KEY, operation_id uuid, function text NOT NULL,
    request jsonb NOT NULL DEFAULT '{}', response jsonb NOT NULL DEFAULT '{}', model text NOT NULL DEFAULT 'uoee-heuristic-v1',
    confidence double precision, approval_state text NOT NULL DEFAULT 'auto', approved_by text,
    created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS job(id uuid PRIMARY KEY, workspace_id uuid, kind text NOT NULL, state text NOT NULL,
  progress numeric(5,2) NOT NULL DEFAULT 0, counters jsonb NOT NULL DEFAULT '{}',
  params jsonb NOT NULL DEFAULT '{}', steps jsonb NOT NULL DEFAULT '[]', error text,
  diagnostics jsonb, cancel_requested bool NOT NULL DEFAULT false, result_ref text,
  created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, finished_at timestamptz);
CREATE TABLE IF NOT EXISTS audit_log(id bigserial PRIMARY KEY, actor text, action text,
  target text, ts timestamptz NOT NULL, payload jsonb);

CREATE TABLE IF NOT EXISTS idempotency(key varchar(120) PRIMARY KEY, params_hash char(64) NOT NULL,
  response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
