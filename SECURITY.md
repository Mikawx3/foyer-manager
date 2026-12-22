# Security policy

Foyer Manager handles household money data. We take security reports seriously.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

- Preferred: [report it privately on GitHub](https://github.com/Mikawx3/foyer-manager/security/advisories/new).
- Or email **foyer-manager@gmail.com** with the subject `SECURITY`.

Include the affected endpoint or page, steps to reproduce, and the impact you observed.
You will get an acknowledgement within 72 hours. We will keep you updated until a fix ships
and credit you in the release notes if you wish.

## Scope

- The code in this repository.
- The hosted instance at [allotwe.com](https://allotwe.com). Test only with accounts and
  households you created yourself. No denial of service, spam, or social engineering.

## How access works

- **Sessions** are signed tokens that carry a version number. "Sign out everywhere", a removed
  access or a Google sign-in that takes over an unverified account ends the older ones.
- **Sign-in** attempts are limited per account and per address. The counters hold keyed hashes,
  never an email or an IP address.
- **Roles**: an admin manages the household, a member edits it, an invited guest without an
  account reads expenses and balances and can add an expense.
- **Invite links** last 14 days. An admin can see and cancel the open ones, and removing someone
  cancels them all.
- **Bank connections** are read-only, go through Enable Banking and are off by default. Only Google
  accounts listed in `BANKING_ALLOWED_EMAILS` can start one, and only the person who started it can
  finish it. Bank credentials never reach this app.
- **Local mode** has no sign-in at all. Never expose it to the internet.

Email addresses are not verified for password accounts, and there is no password reset yet.

## Self-hosting checklist

- Generate `JWT_SECRET` and `POSTGRES_PASSWORD` with the commands in `.env.example`.
- Put a TLS reverse proxy in front, and do not publish the API or database ports.
- Keep private keys (`*.pem`) and `.env` files out of Git.

## Supported versions

Only the latest commit on `main` is supported. Self-hosted instances should update regularly.
