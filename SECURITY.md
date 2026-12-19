# Security Policy

## Supported versions

pdf-to-cbz-app is actively developed. Security fixes land on `main` and ship with the next release where releases exist.

| Version | Supported |
| --- | --- |
| Latest release | ✅ |
| `main` | ✅ |
| Older releases | ❌ |

## Reporting a vulnerability

Please do not open a public issue for security problems. Report privately through GitHub's **Report a vulnerability** form:

<https://github.com/justinmstuart/pdf-to-cbz-app/security/advisories/new>

Include how you found the issue and, if you can, the exact steps or configuration that triggers it. Expect a response within a few days.

## Scope notes

- The Next.js app proxies uploads through `POST /api/pdf-to-cbz`, which reads `API_BASE_URL` and `API_SECRET_KEY` server-side and attaches the bearer token to the backend request. The API secret must never be exposed through a `NEXT_PUBLIC_*` variable.
- Browser uploads pass through the app's route handler to the backend API; the frontend does not persist uploaded files.
- Keep `.env` / `.env.local` and deployment secrets out of source control.
