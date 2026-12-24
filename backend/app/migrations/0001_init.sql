-- Initial schema. All money amounts are integer cents.

CREATE TABLE accounts (
    id INTEGER PRIMARY KEY,
    bank TEXT NOT NULL,                 -- LCL, CIC, ...
    name TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'EUR',
    kind TEXT NOT NULL CHECK (kind IN ('checking', 'savings')),
    initial_balance_cents INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE imports (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    filename TEXT NOT NULL,
    period_start TEXT,
    period_end TEXT,
    opening_balance_cents INTEGER,
    closing_balance_cents INTEGER,
    imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK (kind IN ('fixed', 'variable', 'leak', 'excluded', 'to_trace', 'income', 'unclassified')),
    color TEXT
);

CREATE TABLE transactions (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    import_id INTEGER REFERENCES imports(id),
    op_date TEXT NOT NULL,              -- booking date (ISO)
    purchase_date TEXT,                 -- real card date read from the label, if any
    value_date TEXT,
    raw_label TEXT NOT NULL,
    merchant TEXT,
    amount_cents INTEGER NOT NULL,      -- signed: negative = debit
    origin_currency TEXT,
    origin_amount_cents INTEGER,
    fees_cents INTEGER NOT NULL DEFAULT 0,
    category_id INTEGER REFERENCES categories(id),
    source TEXT NOT NULL CHECK (source IN ('import', 'manual', 'applepay')),
    regretted INTEGER NOT NULL DEFAULT 0,
    fingerprint TEXT NOT NULL UNIQUE
);
CREATE INDEX idx_transactions_op_date ON transactions(op_date);

CREATE TABLE rules (
    id INTEGER PRIMARY KEY,
    pattern TEXT NOT NULL,              -- regex, case-insensitive
    category_id INTEGER NOT NULL REFERENCES categories(id),
    priority INTEGER NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('default', 'correction'))
);

CREATE TABLE budgets (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id),
    month TEXT NOT NULL,                -- YYYY-MM
    amount_cents INTEGER NOT NULL,
    UNIQUE (category_id, month)
);

CREATE TABLE goals (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    target_cents INTEGER NOT NULL,
    target_date TEXT,
    account_id INTEGER REFERENCES accounts(id)
);

CREATE TABLE subscriptions (
    id INTEGER PRIMARY KEY,
    merchant TEXT NOT NULL,
    average_cents INTEGER NOT NULL,
    period_days INTEGER NOT NULL,
    last_payment TEXT,
    active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    type TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    seen INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE fx_rates (
    date TEXT NOT NULL,
    currency TEXT NOT NULL,
    rate_eur REAL NOT NULL,
    PRIMARY KEY (date, currency)
);
