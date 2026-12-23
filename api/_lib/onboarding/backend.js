/* backend.js, where onboarding data lives: Evergreen's own Postgres database (answers)
   and a private Vercel Blob store (files). Nothing here talks to any other product.

   Set by Vercel when the stores are connected to this project:
     DATABASE_URL            Postgres (Neon)
     BLOB_READ_WRITE_TOKEN   private Blob store (or BLOB_STORE_ID with Vercel's own sign-in)

   Tests and the local preview swap in an in-memory version with useBackend(). */

import { AsyncLocalStorage } from "node:async_hooks";

const SCHEMA = [
  `create table if not exists onboarding_clients (
    id uuid primary key, env text not null, business text not null, contact_name text not null, contact_email text not null,
    ctx jsonb not null, token_hash text unique, expires_at timestamptz not null,
    status text not null default 'invited' check (status in ('invited','started','submitted')),
    revision int not null default 0, last_save text, schema_version text, answers jsonb not null default '{}',
    step text, field text, reached int not null default 0,
    reference text unique, submitted_at timestamptz, notified_at timestamptz, reviewed_at timestamptz, reviewed_by text,
    created_by text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create index if not exists onboarding_clients_env on onboarding_clients (env, created_at desc)`,
  `create table if not exists onboarding_files (
    id uuid primary key, client_id uuid not null references onboarding_clients(id) on delete cascade,
    category text not null, kind text not null default '', name text not null, type text not null, size int not null,
    path text not null, ready boolean not null default false, created_at timestamptz not null default now())`,
  `create index if not exists onboarding_files_client on onboarding_files (client_id)`,
  // purpose: client (filling the form), login (one-time email link), staff (signed-in team member)
  `create table if not exists onboarding_sessions (
    token_hash text primary key, env text not null, purpose text not null check (purpose in ('client','login','staff')),
    client_id uuid references onboarding_clients(id) on delete cascade, email text,
    expires_at timestamptz not null, created_at timestamptz not null default now())`,
  `create table if not exists onboarding_log (
    id bigint generated always as identity primary key, env text not null, client_id uuid, who text not null, action text not null,
    at timestamptz not null default now())`,
];

export class NotSetUp extends Error {}

let backend = null, ready = null;
export function useBackend(b) { backend = b; ready = null; }

async function vercelBackend() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new NotSetUp("DATABASE_URL");
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(url);
  const files = async () => {
    if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) throw new NotSetUp("BLOB_READ_WRITE_TOKEN");
    return import("@vercel/blob");
  };
  return {
    query: (text, params = []) => sql.query(text, params),
    async putFile(path, bytes, type) { await (await files()).put(path, bytes, { access: "private", contentType: type, addRandomSuffix: false }); },
    async getFile(path) {
      const out = await (await files()).get(path, { access: "private" });
      if (!out || out.statusCode !== 200) return null;
      return Buffer.from(await new Response(out.stream).arrayBuffer());
    },
    async deleteFiles(paths) { if (paths.length) await (await files()).del(paths); },
  };
}

/** The backend, with its tables in place. Creating them is safe to repeat. */
export async function store() {
  backend ??= await vercelBackend();
  ready ??= (async () => {
    for (const statement of SCHEMA) {
      // Two cold starts can race on "if not exists". The second try then finds the table.
      try { await backend.query(statement); } catch { await backend.query(statement); }
    }
  })().catch((err) => { ready = null; throw err; });
  await ready;
  return backend;
}

/* Which copy of the site is answering, worked out from its address, so it does not depend on
   Vercel's optional system variables. Production, previews and local runs never see each
   other's records, even on one database. */
const current = new AsyncLocalStorage();
export function onSite(req, run) {
  const host = String(req.headers.host ?? "").toLowerCase();
  const env = /^(www\.)?evergreendigitalco\.com$/.test(host) ? "production" : /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "local" : "preview";
  return current.run(env, run);
}
export const envName = () => current.getStore() ?? "preview";
