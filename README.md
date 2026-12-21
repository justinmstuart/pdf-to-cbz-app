# PDF → CBZ App

[![CI](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml/badge.svg)](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml)
[![Storybook](https://img.shields.io/badge/Storybook-deployed-ff4785?logo=storybook&logoColor=white)](https://justinmstuart.github.io/pdf-to-cbz-app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A web application for converting PDF files into CBZ archives — a comic book-friendly format compatible with most e-readers and comic book readers.

Backend API: [pdf-to-cbz-api](https://github.com/justinmstuart/pdf-to-cbz-api).

Files are processed entirely through a backend API and are **never stored** by this frontend application.

## Screenshot

![PDF → CBZ App home page in a dark neon pixel style: a "PDF → CBZ" heading, an upload panel that says "Drop file here or click to browse" with a Select PDF File button, and three cards for Open Source, Private and Compatible](docs/screenshot.png)

## Features

- **Drag & drop or click-to-upload** PDF conversion
- **Instant download** — the converted CBZ file is downloaded automatically
- **Privacy-first** — files are passed directly to the API and not retained
- **Dockerised** — ships with a multi-stage Dockerfile and `docker-compose.yml`

## Architecture and Request Flow

The project is a Next.js frontend that talks to the companion Flask API, [pdf-to-cbz-api](https://github.com/justinmstuart/pdf-to-cbz-api). The browser never calls the Flask API directly and never sees its bearer token: uploads flow through a Next.js route handler that adds the token server-side.

```mermaid
flowchart LR
    A[Drop or select a PDF] --> B[Browser POST /api/pdf-to-cbz]
    B --> C[Next.js route handler attaches bearer token]
    C --> D[Flask API POST /pdf-to-cbz/]
    D --> E[python-utils renders and packages CBZ]
    E --> F[Flask returns CBZ attachment]
    F --> G[Browser downloads CBZ blob]
```

1. The user selects or drops a `.pdf` file in the browser.
2. The frontend POSTs the file as `multipart/form-data` to the local Next.js route handler (`POST /api/pdf-to-cbz`).
3. The route handler reads `API_BASE_URL` and `API_SECRET_KEY` at request time, streams the upload to the backend API (`POST /pdf-to-cbz/`) with `Authorization: Bearer <API_SECRET_KEY>`, and preserves the multipart boundary. See [`src/app/api/pdf-to-cbz/route.ts`](src/app/api/pdf-to-cbz/route.ts).
4. The Flask API validates the upload, converts it using its `python-utils` submodule, and returns a CBZ binary response.
5. The route handler streams the CBZ response and its `Content-Type` / `Content-Disposition` headers back to the browser.
6. The browser downloads the blob with the original filename and a `.cbz` extension (`src/utils/blob.ts`).

### Running the app and API together

Start the backend API first, using its [setup guide](https://github.com/justinmstuart/pdf-to-cbz-api#setup). It requires a non-empty `API_SECRET`; remember the value you choose.

For local Flask development the API runs on `http://localhost:5000`; for Docker/gunicorn it runs on `http://localhost:8000`. Then configure the frontend in `.env.local`:

```env
API_BASE_URL=http://localhost:8000
API_SECRET_KEY=your-secret-key-here
NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/justinmstuart/pdf-to-cbz-app
```

`API_BASE_URL` is read by the server-side route handler, so it must be reachable from the Next.js server (not just from the browser). `API_SECRET_KEY` must match the API's `API_SECRET`. Start the frontend with `npm run dev` (or `docker compose up --build`) and open [http://localhost:3000](http://localhost:3000).

If you call the API directly from a browser origin instead of through the Next.js proxy, add that origin to the API's `CORS_ALLOWED_ORIGINS` allowlist.

### Error handling

- Missing server configuration (`API_BASE_URL` or `API_SECRET_KEY`) makes the proxy return `500` with a JSON error before contacting the API.
- Non-`multipart/form-data` requests return `400`; requests without a body return `400`.
- If the API is unreachable, or returns a successful status with an empty body, the proxy returns `502`.
- Non-2xx responses from the API are forwarded with the API's status code and body detail wrapped as `{ "error": "..." }`.
- In the browser, `useFetch` logs the response/error to the console and throws; `usePdfToCbzConverter` catches it, logs `console.error`, and clears the loading state. The UI does not currently show an inline error message to the user.

### Timeouts, upload limits, and privacy

- **Timeouts:** Neither the browser nor the Next.js proxy sets an explicit timeout. The Flask API's gunicorn deployment defaults to `GUNICORN_TIMEOUT=120` seconds. Hosting platforms or reverse proxies in front of either service may enforce their own request timeouts and body-size limits.
- **Upload limits:** The API defaults `MAX_CONTENT_LENGTH` and `MAX_FORM_MEMORY_SIZE` to `1,048,576,000` bytes each; see the [API reference](https://github.com/justinmstuart/pdf-to-cbz-api#api-reference) for status codes and configuration. The proxy streams the upload without buffering it in memory, and a platform in front of the app can impose a lower request limit.
- **Privacy:** Files are sent to the app's route handler only to be streamed to the API; the frontend does not write uploads to disk or retain them. The API writes temporary files while converting and removes them on the successful conversion path. This project keeps no user accounts or stored conversion history.

### Design decisions and tradeoffs

- **Server-side API secret:** The bearer token lives only in server-side environment variables. Next.js inlines every `NEXT_PUBLIC_*` variable into the browser bundle, so API credentials must never use that prefix. The tradeoff is that uploads pass through the Next.js server, and `API_BASE_URL`/`API_SECRET_KEY` are runtime secrets rather than build-time `NEXT_PUBLIC_*` values.
- **Shared bearer auth:** The API uses one shared secret rather than per-user authentication. Anyone who can reach the deployed route can convert PDFs; add authentication or rate limiting before exposing it as a public multi-tenant service.
- **Streaming proxy:** The route handler forwards `request.body` as a stream to avoid buffering large PDFs, which requires the Node runtime and `duplex: 'half'` on Node's `fetch`. It also forwards the upstream `Content-Type` and `Content-Disposition` headers so the browser receives a CBZ attachment.
- **Client-side download:** The browser derives the download filename by replacing `.pdf` with `.cbz` on the original filename and creates a temporary object URL; the server-provided filename is a sanitized fallback.

## Tech Stack

| Category       | Technology                      |
|----------------|---------------------------------|
| Framework      | [Next.js 16](https://nextjs.org/) (App Router) |
| Language       | TypeScript                      |
| Styling        | Tailwind CSS 4                  |
| Testing        | Jest + React Testing Library    |
| Component Dev  | Storybook 10                    |
| Linting        | ESLint + Prettier               |
| Runtime        | Node.js 22 (Docker)             |

## Getting Started

### Prerequisites

- Node.js 22+
- A running instance of the PDF-to-CBZ backend API

### Installation

```bash
npm install
```

### Environment Variables

Copy `.env.example` to `.env.local` and fill in the values:

```bash
cp .env.example .env.local
```

| Variable | Description | Example |
|---|---|---|
| `API_BASE_URL` | Base URL of the backend API, read by the server-side proxy | `http://localhost:8000` (Docker) or `http://localhost:5000` (local Flask) |
| `API_SECRET_KEY` | Bearer token the server-side proxy sends to the API | `your-secret-key` |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | GitHub repo URL shown in the footer | `https://github.com/justinmstuart/pdf-to-cbz-app` |

`API_BASE_URL` and `API_SECRET_KEY` are server-only. Do not rename them to `NEXT_PUBLIC_*` — Next.js inlines every `NEXT_PUBLIC_*` variable into the browser bundle, which is exactly what the proxy exists to prevent.

### Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build for production |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run format` | Format code with Prettier |
| `npm test` | Run the test suite |
| `npm run test:watch` | Run tests in watch mode |
| `npm run storybook` | Start Storybook on port 6006 |
| `npm run build-storybook` | Build a static Storybook |

### Storybook

The hosted Storybook is published at [https://justinmstuart.github.io/pdf-to-cbz-app/](https://justinmstuart.github.io/pdf-to-cbz-app/). Pushes to `main` deploy it automatically through the `Deploy Storybook to GitHub Pages` workflow, and pull requests build the static Storybook to verify it before merge.

To build and preview it locally:

```bash
npm run build-storybook
npm run storybook
```

When building for GitHub Pages, the workflow sets `STORYBOOK_BASE_PATH=/pdf-to-cbz-app/` so the static build serves its assets from the project-site subpath. Local builds use the default root path.

## Docker

### Build and Run with Docker Compose

```bash
API_BASE_URL=http://your-api:8000 \
API_SECRET_KEY=your-secret \
NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/justinmstuart/pdf-to-cbz-app \
docker compose up --build
```

The app will be available at [http://localhost:3000](http://localhost:3000). `API_BASE_URL` and `API_SECRET_KEY` are runtime environment variables — changing them does not require a rebuild.

### Build Manually

```bash
docker build \
  --build-arg NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/justinmstuart/pdf-to-cbz-app \
  -t pdf-to-cbz-app .

docker run -p 3000:3000 \
  -e API_BASE_URL=http://your-api:8000 \
  -e API_SECRET_KEY=your-secret \
  pdf-to-cbz-app
```

> **Note:** `NEXT_PUBLIC_*` variables are inlined at build time by Next.js. You must pass them as Docker build arguments — runtime environment variables will not work for these. `API_BASE_URL` and `API_SECRET_KEY` are the opposite: they are read at request time by the server-side proxy, so they are passed as runtime environment variables and changing them never requires a rebuild.

## Project Structure

```
src/
├── app/            # Next.js App Router pages and layout
│   └── api/pdf-to-cbz/route.ts    # Server-side proxy: attaches the API bearer token
├── components/     # Reusable UI components (each with optional stories)
├── hooks/          # Custom React hooks
│   ├── useFetch.tsx              # Low-level fetch wrapper
│   └── usePdfToCbzConverter.tsx  # Orchestrates upload and download
└── utils/
    └── blob.ts     # Utility for triggering browser file downloads
```

## Contributing

Pull requests and issues are welcome. Please open an issue first to discuss significant changes.

## License

This project is licensed under the [MIT License](LICENSE).
