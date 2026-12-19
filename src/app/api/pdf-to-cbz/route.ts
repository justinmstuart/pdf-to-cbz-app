/**
 * Server-side proxy for PDF → CBZ conversion.
 *
 * The browser uploads the PDF to this route, which forwards it to the Flask
 * API with the bearer token attached server-side. The API secret never ships
 * in the client bundle — Next.js inlines every NEXT_PUBLIC_* variable into
 * the browser build, so the secret must only ever be read here.
 */

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  // Read configuration per request so it stays a runtime variable in the
  // standalone build instead of a build-time constant.
  const apiBaseUrl = process.env.API_BASE_URL;
  const apiSecretKey = process.env.API_SECRET_KEY;

  if (!apiBaseUrl) {
    return Response.json(
      { error: 'Missing server configuration: API_BASE_URL is not set.' },
      { status: 500 },
    );
  }

  if (!apiSecretKey) {
    return Response.json(
      { error: 'Missing server configuration: API_SECRET_KEY is not set.' },
      { status: 500 },
    );
  }

  const contentType = request.headers.get('content-type');
  if (!contentType?.startsWith('multipart/form-data')) {
    return Response.json(
      { error: 'Expected a multipart/form-data file upload.' },
      { status: 400 },
    );
  }

  if (!request.body) {
    return Response.json({ error: 'No file in request.' }, { status: 400 });
  }

  const upstreamUrl = `${apiBaseUrl.replace(/\/+$/, '')}/pdf-to-cbz/`;

  let upstream: Response;
  try {
    // Stream the upload through without buffering, preserving the
    // multipart boundary from the incoming Content-Type. Node's fetch
    // (undici) requires duplex: 'half' when sending a stream body; the
    // DOM lib types do not model that option yet.
    const init: RequestInit & { duplex?: 'half' } = {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiSecretKey}`,
        'Content-Type': contentType,
      },
      body: request.body,
      duplex: 'half',
    };

    upstream = await fetch(upstreamUrl, init);
  } catch (error) {
    console.error('Error proxying PDF conversion request:', error);
    return Response.json(
      { error: 'Could not reach the conversion API.' },
      { status: 502 },
    );
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    return Response.json(
      { error: detail || upstream.statusText },
      { status: upstream.status },
    );
  }

  if (!upstream.body) {
    return Response.json(
      { error: 'The conversion API returned an empty response.' },
      { status: 502 },
    );
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type':
        upstream.headers.get('content-type') ?? 'application/octet-stream',
      'Content-Disposition':
        upstream.headers.get('content-disposition') ??
        'attachment; filename="converted.cbz"',
    },
  });
}
