-- Skema PostgreSQL FlowOps (Repeatable Migration)
-- Mendukung pembuatan tabel berulang (idempotent) tanpa error jika tabel sudah ada.

BEGIN;

CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text NOT NULL UNIQUE,
    role text NOT NULL CHECK (role IN ('owner', 'operator')),
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY,
    marketplace_order_id text NOT NULL UNIQUE,
    status text NOT NULL,
    processing_deadline timestamptz,
    assignee_id text REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    source text NOT NULL CHECK (source IN ('csv', 'webhook')),
    source_event_id text NOT NULL,
    event_type text NOT NULL,
    occurred_at timestamptz NOT NULL,
    UNIQUE (source, source_event_id)
);

-- Event payloads and snapshot ordering for FO-11; safe for existing databases.
ALTER TABLE order_events ADD COLUMN IF NOT EXISTS payload jsonb;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_event_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS last_event_key text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS handoff_deadline timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS requires_shipping_label boolean;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_label_ready boolean;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_label_updated_at timestamptz;
UPDATE orders o SET last_event_at = latest.occurred_at,
    last_event_key = latest.event_key
FROM (SELECT DISTINCT ON (order_id) order_id, occurred_at,
      source || ':' || source_event_id AS event_key FROM order_events
      ORDER BY order_id, occurred_at DESC, (source || ':' || source_event_id) COLLATE "C" DESC) latest
WHERE o.id = latest.order_id AND o.last_event_at IS NULL;

CREATE TABLE IF NOT EXISTS exceptions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    rule_code text NOT NULL,
    priority text NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status text NOT NULL CHECK (status IN ('open', 'in_progress', 'resolved')),
    reason text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Pastikan constraint priority mencakup 'critical' jika tabel sudah dibuat sebelumnya
ALTER TABLE exceptions DROP CONSTRAINT IF EXISTS exceptions_priority_check;
ALTER TABLE exceptions ADD CONSTRAINT exceptions_priority_check CHECK (priority IN ('low', 'medium', 'high', 'critical'));

CREATE TABLE IF NOT EXISTS action_logs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    exception_id bigint NOT NULL REFERENCES exceptions(id) ON DELETE CASCADE,
    actor_id text NOT NULL REFERENCES users(id),
    action text NOT NULL,
    note text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Indeks performa query antrean dan pencarian
CREATE INDEX IF NOT EXISTS idx_orders_assignee ON orders(assignee_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_order_events_order_id ON order_events(order_id);
CREATE INDEX IF NOT EXISTS idx_exceptions_order_id ON exceptions(order_id);
CREATE INDEX IF NOT EXISTS idx_exceptions_status ON exceptions(status);
CREATE INDEX IF NOT EXISTS idx_exceptions_priority ON exceptions(priority);
CREATE INDEX IF NOT EXISTS idx_action_logs_exception ON action_logs(exception_id);

-- Persistent exception workflow and recipient-scoped notifications (FO-14).
ALTER TABLE exceptions ADD COLUMN IF NOT EXISTS assignee_id text REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE exceptions ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1 CHECK(version >= 1);
ALTER TABLE exceptions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE exceptions ADD COLUMN IF NOT EXISTS detection_key text;
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS before_state jsonb;
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS after_state jsonb;
-- Preserve historical duplicates: fail rather than silently remove their audit history.
CREATE UNIQUE INDEX IF NOT EXISTS idx_exceptions_active_rule ON exceptions(order_id,rule_code) WHERE status IN ('open','in_progress');
CREATE INDEX IF NOT EXISTS idx_exceptions_assignee ON exceptions(assignee_id);
CREATE TABLE IF NOT EXISTS notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 recipient_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 exception_id bigint NOT NULL REFERENCES exceptions(id) ON DELETE CASCADE,
 kind text NOT NULL,
 priority text NOT NULL CHECK(priority IN ('low','medium','high','critical')),
 dedupe_key text NOT NULL UNIQUE,
 read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id,created_at DESC);
-- AI triage of buyer complaints (FO-15). One current result per exception; history lives in action_logs.
CREATE TABLE IF NOT EXISTS exception_triage (
 exception_id bigint PRIMARY KEY REFERENCES exceptions(id) ON DELETE CASCADE,
 source text CHECK(source IN ('ai','manual')),
 category text CHECK(category IN ('damaged_item','wrong_item','missing_item','not_as_described','delivery_problem','other')),
 summary text CHECK(char_length(summary) <= 500),
 urgency text CHECK(urgency IN ('low','medium','high')),
 suggested_action text CHECK(char_length(suggested_action) <= 500),
 confidence double precision CHECK(confidence BETWEEN 0 AND 1),
 provider text,
 model text,
 input_hash text,
 analysis_status text CHECK(analysis_status IN ('pending','succeeded','failed')),
 error_code text,
 request_id text,
 started_at timestamptz,
 corrected_by text REFERENCES users(id),
 updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
