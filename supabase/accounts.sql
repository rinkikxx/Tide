CREATE SCHEMA IF NOT EXISTS tide_private;
REVOKE ALL ON SCHEMA tide_private FROM PUBLIC;

CREATE TABLE IF NOT EXISTS tide_private.accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    first_name varchar(60),
    last_name varchar(60),
    phone varchar(25),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tide_private.sessions (
    token_hash text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES tide_private.accounts ON DELETE CASCADE,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);

ALTER TABLE tide_private.accounts ADD COLUMN IF NOT EXISTS trial_until timestamptz;

CREATE TABLE IF NOT EXISTS tide_private.drafts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES tide_private.accounts ON DELETE CASCADE,
    title varchar(80) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drafts_owner ON tide_private.drafts (owner_id);
