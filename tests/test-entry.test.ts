import { expect, it, vi } from "vitest";
vi.mock("../worker/index", () => ({ default: { fetch: async () => new Response("site") } }));
const { default: entry } = await import("../worker/test-entry");
const go = (pw?: string, auth?: string) => entry.fetch(new Request("https://t/", auth ? { headers: { authorization: `Basic ${btoa(auth)}` } } : {}), { TEST_PASSWORD: pw } as never, { waitUntil() {} });
it("is locked until a password is set", async () => expect((await go(undefined, "test:")).status).toBe(503));
it("refuses a missing or wrong password", async () => { expect((await go("s")).status).toBe(401); expect((await go("s", "test:x")).status).toBe(401); });
it("opens with the right one", async () => expect(await (await go("s", "test:s")).text()).toBe("site"));
it("has no scheduled jobs", () => expect("scheduled" in entry).toBe(false));
