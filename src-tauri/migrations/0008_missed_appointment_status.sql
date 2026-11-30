-- Adds 'missed' status for appointments whose end time passed without completion/cancellation,
-- plus missed_acknowledged_at so the Missed Appointments modal only displays unreviewed missed sessions.

CREATE TABLE appointments_new (
    id TEXT PRIMARY KEY NOT NULL,
    client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
    session_plan_id TEXT NULL REFERENCES session_plans(id) ON DELETE SET NULL,
    start_utc TEXT NOT NULL,
    end_utc TEXT NOT NULL,
    timezone TEXT NOT NULL CHECK (length(trim(timezone)) > 0),
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'missed')),
    notes TEXT NULL,
    missed_acknowledged_at TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (end_utc > start_utc)
);

INSERT INTO appointments_new (
    id, client_id, session_plan_id, start_utc, end_utc,
    timezone, status, notes, missed_acknowledged_at, created_at, updated_at
)
SELECT
    id, client_id, session_plan_id, start_utc, end_utc,
    timezone, status, notes, NULL, created_at, updated_at
FROM appointments;

DROP TABLE appointments;

ALTER TABLE appointments_new RENAME TO appointments;

CREATE INDEX IF NOT EXISTS idx_appointments_start_utc
    ON appointments (start_utc ASC);

CREATE INDEX IF NOT EXISTS idx_appointments_client_start
    ON appointments (client_id, start_utc DESC);

CREATE INDEX IF NOT EXISTS idx_appointments_status_start
    ON appointments (status, start_utc ASC);

CREATE INDEX IF NOT EXISTS idx_appointments_plan_start
    ON appointments (session_plan_id, start_utc ASC);

CREATE INDEX IF NOT EXISTS idx_appointments_missed_unacked
    ON appointments (status, missed_acknowledged_at);
