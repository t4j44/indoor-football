// Read at request time, never inlined into the build.
export const env = (k: string) => process.env[k] ?? '';
/** Set SITE_URL in production. The fallback is for local use, where Astro's own idea of the host is not reliable. */
export const siteUrl = (req: Request) =>
  (env('SITE_URL') || `${req.headers.get('x-forwarded-proto') ?? 'http'}://${req.headers.get('host')}`).replace(/\/$/, '');
