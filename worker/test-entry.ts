// The test site (wrangler.test.jsonc): the same Worker behind a password, so nobody else can spend the
// test AI key. Stays locked until TEST_PASSWORD is set. User name: test. No scheduled jobs.
import site from "./index";

type SiteEnv = Parameters<typeof site.fetch>[1];

const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export default {
  async fetch(request: Request, env: SiteEnv, ctx: { waitUntil: (p: Promise<unknown>) => void }): Promise<Response> {
    const password = typeof env.TEST_PASSWORD === "string" ? env.TEST_PASSWORD : "";
    if (!password) return new Response("Test site locked: set TEST_PASSWORD.", { status: 503 });
    const [a, b] = await Promise.all([digest(request.headers.get("authorization") ?? ""), digest(`Basic ${btoa(`test:${password}`)}`)]);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    if (diff) return new Response("Password needed", { status: 401, headers: { "www-authenticate": 'Basic realm="Cadus test"' } });
    const res = await site.fetch(request, env, ctx);
    const h = new Headers(res.headers);
    h.set("x-robots-tag", "noindex");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  },
};
