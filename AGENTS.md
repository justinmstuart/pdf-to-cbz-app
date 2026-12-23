# AGENTS.md

## Project overview

PDF to CBZ App is a Next.js 16 / React 19 / TypeScript frontend that lets users upload a PDF in the browser and download the converted CBZ archive. The browser posts to the local Next.js route handler at `/api/pdf-to-cbz`, which streams the multipart upload to the Flask API with the server-side `API_SECRET_KEY` attached. The API secret must never be exposed through `NEXT_PUBLIC_*` variables or the client bundle. Storybook documents the UI components.

## Repository map

- `src/app/api/pdf-to-cbz/route.ts`: server-side streaming proxy to the conversion API.
- `src/app/page.tsx`, `src/app/layout.tsx`: main page, metadata, and root layout.
- `src/hooks/useFetch.tsx`, `src/hooks/usePdfToCbzConverter.tsx`: upload request and conversion orchestration.
- `src/utils/blob.ts`: browser download helper.
- `src/components/`: reusable UI components, tests, and Storybook stories.
- `src/**/*.test.tsx`, `src/**/*.test.ts`: Jest and React Testing Library tests.
- `jest.config.ts`, `jest.setup.ts`, `eslint.config.mjs`, `.prettierrc`: test, lint, and formatting configuration.
- `Dockerfile`, `docker-compose.yml`, `.env.example`: container and environment configuration.
- `.github/workflows/ci.yml`: required lint, test, and build checks.
- `.github/workflows/storybook-pages.yml`: Storybook build and GitHub Pages deployment.
- `README.md`: setup, architecture, configuration, and deployment documentation.

## Setup and development commands

Use Node.js 22 and run commands from the repository root:

```bash
npm ci
npm run lint
npm test
npm run build
npm run build-storybook
```

Local development and component work:

```bash
npm run dev
npm run storybook
```

Configure `.env.local` from `.env.example` before starting the app; `API_BASE_URL` must be reachable from the Next.js server, and `API_SECRET_KEY` must match the API's `API_SECRET`.

## Coding conventions and safeguards

- Follow the existing TypeScript, ESLint, Prettier, and Tailwind conventions; keep components and hooks typed.
- Keep `API_SECRET_KEY` server-side only. Never prefix secrets with `NEXT_PUBLIC_` or read them in client components.
- Preserve the streaming proxy behavior, including forwarding the multipart boundary and streaming the upstream response body.
- When changing request/error handling, surface safe, user-visible errors and set explicit timeouts. The current hooks only log to the console and set no timeout (see README).
- Keep download/object-URL cleanup browser-safe; avoid premature revocation or leaks when changing download code.
- Add or update tests for route handlers, hooks, and components when behavior changes; keep Storybook stories in sync with component props.
- Do not commit `.env*` secrets, `.next/`, `node_modules/`, `storybook-static/`, or coverage output.
- Update `README.md` when setup, environment variables, API behavior, or deployment instructions change.

## Testing guidance

- Tests use Jest with React Testing Library; route handler tests run in the node environment.
- Add or update tests for every behavior change, including error responses, proxy validation, timeouts, component props, and download handling.
- Tests must not call the real conversion API or require network access; mock `fetch` and browser APIs.
- Run the full lint, test, build, and Storybook build commands above before finishing.

## Adversarial review workflow

Self-review is not sufficient. Before finishing any change:

1. Run the relevant linter and test suite.
2. Spawn one or more fresh adversarial reviewer subagent(s) with the diff, changed files, and issue context. Ask them to try to break the change: secret exposure, proxy/auth/rate-limit issues, malformed uploads, error-handling gaps, browser download edge cases, React/TypeScript bugs, accessibility regressions, workflow permission issues, and missing tests.
3. Address every finding, or explicitly document why a finding is not applicable or is out of scope.
4. Rerun the lint, test, and build commands after making fixes.
5. Do not report the change as complete until the adversarial review is finished and its findings are resolved or documented.

## Contribution checklist

Before submitting a change:

1. Review the diff for unrelated edits, generated files, and local configuration.
2. Confirm documentation, tests, and stories reflect any changed behavior.
3. Run `npm run lint`, `npm test`, `npm run build`, and `npm run build-storybook`.
4. Complete the adversarial review workflow above.
5. Use concise conventional commit messages, such as `docs: add agent instructions` or `fix: show conversion errors in the UI`.
6. Reference the relevant GitHub issue in the pull request. External pull requests require approval from `@justinmstuart` under `.github/workflows/require-owner-review.yml`.
