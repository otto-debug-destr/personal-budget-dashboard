# Personal Budget Dashboard

A private, single-user web app that turns bank statements into one practical answer: **how much can I spend per day until the end of the month?**

It imports CSV statements from the French bank LCL, categorises transactions and tracks spending against a budget. It never connects to a bank account or moves money.

## Features

- **Daily allowance** based on the remaining monthly budget
- **Category budgets** with automatic, rule-based classification
- **Spending leaks**: counters for small recurring costs such as ride-hailing or bank fees
- **Financial runway**: how many months the available money can last
- **Corrections that stick**: recategorising a merchant also applies to future imports
- **Manual entries** and a way to flag purchases you regret
- **Installable interface** (PWA)

## Engineering choices

- **Money is stored as integer cents**, which avoids floating-point errors.
- **Imports are checked.** A statement whose transactions do not match its balances is rejected.
- **Imports are repeatable.** Importing the same file twice adds nothing, while genuine identical purchases are kept.
- **Personal rules stay outside the code**, in a YAML file that is not committed.
- **Optional login** with a scrypt password hash, a signed session cookie and a lockout after repeated failures.

## Stack

| Part | Technology |
|---|---|
| Backend | Python 3.12, FastAPI, Pydantic, SQLite |
| Frontend | React, TypeScript, Vite |
| Tests | pytest |
| Deployment | systemd, Caddy (HTTPS), scheduled backups |

## Getting started

Requires [uv](https://docs.astral.sh/uv/), Node.js and `make`.

```bash
cp config/rules.example.yaml config/rules.yaml
make install
make dev
```

The app opens on `http://localhost:5173` and the API runs on port 8000. The example rules are fictional: edit `config/rules.yaml` to set your own budget and categories.

```bash
make test
```

The tests use the example rules and a synthetic bank statement.

## Privacy

Bank statements, the database and personal rules are excluded from the repository. The interface is in French.
