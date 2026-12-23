/* Local preview of onboarding with a throwaway in-memory database and file store.
   Usage: npm install, then npm run dev:onboarding, then open http://localhost:3000/onboarding/staff/
   Emails are printed here instead of being sent. Everything disappears when you stop it. */
import { PGlite } from "@electric-sql/pglite";
import { useBackend } from "../api/_lib/onboarding/backend.js";

export function memoryBackend() {
  const db = new PGlite(), files = new Map();
  return {
    files, fail: false,
    async query(text, params) { return (await db.query(text, params)).rows; },
    async putFile(path, bytes, type) { if (this.fail) throw new Error("storage down"); files.set(path, { bytes: Buffer.from(bytes), type }); },
    async getFile(path) { return files.get(path)?.bytes ?? null; },
    async deleteFiles(paths) { for (const p of paths) files.delete(p); },
  };
}
export const outbox = [];
/** Catches email on its way to Resend, so tests and previews never send any. */
export function catchEmail() {
  process.env.RESEND_API_KEY = "local-only";
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://api.resend.com/")) return real(url, init);
    if (outbox.down) return new Response("{}", { status: 500 });
    outbox.push(JSON.parse(init.body));
    return Response.json({ id: "local" });
  };
}

if (process.argv[1]?.endsWith("onboarding-dev.mjs")) {
  catchEmail();
  outbox.push = (mail) => { console.log(`\nEmail to ${mail.to}: ${mail.subject}\n${mail.html.match(/href="([^"]+)"/)?.[1] ?? ""}`); return 1; };
  useBackend(memoryBackend());
  await import("./dev-server.mjs");
}
