# PDF → CBZ App

[![CI](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml/badge.svg)](https://github.com/justinmstuart/pdf-to-cbz-app/actions/workflows/ci.yml)
[![Storybook](https://img.shields.io/badge/Storybook-deployed-ff4785?logo=storybook&logoColor=white)](https://justinmstuart.github.io/pdf-to-cbz-app/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A web application for converting PDF files into CBZ archives — a comic book-friendly format compatible with most e-readers and comic book readers.

Backend API: [pdf-to-cbz-api](https://github.com/justinmstuart/pdf-to-cbz-api).

Files are processed entirely through a backend API and are **never stored** by this frontend application.

## Features

- **Drag & drop or click-to-upload** PDF conversion
- **Instant download** — the converted CBZ file is downloaded automatically
- **Privacy-first** — files are passed directly to the API and not retained
- **Dockerised** — ships with a multi-stage Dockerfile and `docker-compose.yml`

## How It Works

1. The user selects or drops a `.pdf` file
2. The frontend POSTs the file to a local Next.js route handler (`POST /api/pdf-to-cbz`)
3. The route handler attaches the bearer token server-side and forwards the file to the backend API (`POST /pdf-to-cbz/`) — the API secret never reaches the browser
4. The API returns a CBZ binary response
5. The browser downloads the file with the original filename and a `.cbz` extension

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
