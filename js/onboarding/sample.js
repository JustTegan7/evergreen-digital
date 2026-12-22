/* sample.js, made-up data and a pretend server for design review only.
   Nothing is sent or stored. app.js only loads this on localhost and Vercel preview addresses. */

const ctx = {
  business: "Pinecone Games", hasDemo: true, scope: ["contact_form", "events", "store"],
  plan: { status: "confirmed", tier: "Growth", addOns: ["Online store"] },
  projectContact: { name: "The Evergreen team", email: "hello@evergreendigitalco.com" },
  prefill: { businessName: "Pinecone Games", industry: "game", contactName: "Alex Morgan", contactEmail: "alex@example.com", siteStatus: "yes", siteUrl: "https://pinecone-games.example.com/" },
};
export const SAMPLE = { ctx };

const BLANK = { ...ctx, business: "Juniper Lane Studio", hasDemo: false, scope: [], plan: { status: "proposed", tier: "Basic", addOns: [] }, prefill: { businessName: "Juniper Lane Studio", contactName: "Riley Chen", contactEmail: "riley@example.com" } };

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const online = () => { if (!navigator.onLine) throw new Error("offline"); };

/** Same shape the real server connection will have: open, save, upload, updateFile, removeFile, submit. */
export function sampleStore(kind) {
  let revision = 0;
  return {
    sample: true,
    async open() { return { ctx: kind === "blank" ? BLANK : ctx, draft: null }; },
    async save() { await wait(350); online(); return { revision: ++revision }; },
    async upload(file, category, onProgress) {
      for (const p of [25, 60, 100]) { await wait(180); online(); onProgress(p); }
      return { id: crypto.randomUUID() };
    },
    async updateFile() { online(); },
    async removeFile() { await wait(100); online(); },
    async submit() { await wait(700); online(); return { reference: "SAMPLE-0001" }; },
  };
}
