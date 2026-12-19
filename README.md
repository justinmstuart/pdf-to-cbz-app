# PDF → CBZ App

[![CI](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml/badge.svg)](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A web application for converting PDF files into CBZ archives — a comic book-friendly format compatible with most e-readers and comic book readers.

Backend API: [pdf-to-cbz-api](https://github.com/justinmstuart/pdf-to-cbz-api).

The browser sends PDFs to the configured backend API for conversion. The frontend does not keep a copy on its server.

## Features

- **Drag & drop or click-to-upload** PDF conversion
- **Instant download** — the converted CBZ file is downloaded automatically
- **Direct upload** — the browser sends the file to the API without routing it through the frontend server
- **Dockerised** — ships with a multi-stage Dockerfile and `docker-compose.yml`

## Architecture and request flow

The Next.js app provides the UI. The browser uploads directly to the companion
[Flask API](https://github.com/justinmstuart/pdf-to-cbz-api), which uses its
`python-utils` submodule to convert the PDF and returns the CBZ as a binary
attachment. Next.js does not proxy the upload.

```mermaid
flowchart LR
    A[Drop or select a PDF] --> B[Browser sends multipart POST]
    B --> C[Flask validates the upload and converts it via python-utils]
    C --> D[API returns a CBZ attachment]
    D --> E[Browser downloads the response blob]
```

The browser sends `POST /pdf-to-cbz/` with a multipart `file` field. On success
it downloads the response with the original filename and a `.cbz` extension.
On failure, the frontend clears the spinner and logs the error to the browser
console; it does not show an inline error.

- **Timeouts:** The browser request has no explicit timeout. The API's
  Gunicorn deployment defaults to 120 seconds via `GUNICORN_TIMEOUT`.
- **Upload limits:** The API defaults both `MAX_CONTENT_LENGTH` and
  `MAX_FORM_MEMORY_SIZE` to 1,048,576,000 bytes. A deployment proxy can impose
  a lower limit. This is a request-size limit, not a promise that a PDF of
  that exact size will upload.
- **File handling:** The frontend has no server-side upload storage. The API
  writes temporary files during conversion and removes them on the successful
  path. Do not assume that every failure path removes temporary files.

### Run both services locally

Start the API using its [setup guide](https://github.com/justinmstuart/pdf-to-cbz-api#setup).
Then set `NEXT_PUBLIC_API_BASE_URL` to an address reachable from the browser:
`http://localhost:5000` for Flask development or `http://localhost:8000` for
Docker/Gunicorn. If the API's allowed origins are restricted, include the
frontend origin (normally `http://localhost:3000`). Continue with the frontend
setup below and try a non-sensitive sample PDF.

### Design tradeoffs

Direct uploads keep the Next.js server out of the conversion path, but require
a browser-reachable API and a matching cross-origin configuration.
`NEXT_PUBLIC_*` settings are built into the browser bundle. The configured
Bearer value is browser-visible, not per-user authentication; do not place
private credentials in public settings.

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
| `NEXT_PUBLIC_API_BASE_URL` | Base URL of the backend API | `http://localhost:8000` (Docker) or `http://localhost:5000` (local Flask) |
| `NEXT_PUBLIC_API_SECRET_KEY` | Browser-visible Bearer value sent to the API (not a private credential) | `local-development-value` |
| `NEXT_PUBLIC_GITHUB_REPO_URL` | GitHub repo URL shown in the footer | `https://github.com/justinmstuart/pdf-to-cbz-app` |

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

## Docker

### Build and Run with Docker Compose

```bash
NEXT_PUBLIC_API_BASE_URL=http://your-api:8000 \
NEXT_PUBLIC_API_SECRET_KEY=your-secret \
NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/justinmstuart/pdf-to-cbz-app \
docker compose up --build
```

The app will be available at [http://localhost:3000](http://localhost:3000).

### Build Manually

```bash
docker build \
  --build-arg NEXT_PUBLIC_API_BASE_URL=http://your-api:8000 \
  --build-arg NEXT_PUBLIC_API_SECRET_KEY=your-secret \
  --build-arg NEXT_PUBLIC_GITHUB_REPO_URL=https://github.com/justinmstuart/pdf-to-cbz-app \
  -t pdf-to-cbz-app .

docker run -p 3000:3000 pdf-to-cbz-app
```

> **Note:** `NEXT_PUBLIC_*` variables are inlined at build time by Next.js. You must pass them as Docker build arguments — runtime environment variables will not work for these.

## Project Structure

```
src/
├── app/            # Next.js App Router pages and layout
├── components/     # Reusable UI components (each with optional stories)
├── hooks/          # Custom React hooks
│   ├── useFetch.tsx              # Low-level fetch wrapper with Bearer auth
│   └── usePdfToCbzConverter.tsx  # Orchestrates upload and download
├── utils/
│   └── blob.ts     # Utility for triggering browser file downloads
└── env.ts          # Centralised environment variable access
```

## Contributing

Pull requests and issues are welcome. Please open an issue first to discuss significant changes.

## License

This project is licensed under the [MIT License](LICENSE).
