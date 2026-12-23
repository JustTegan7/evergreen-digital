/* server-store.js, talks to /api/onboarding. The session lives in a cookie this code cannot read,
   and nothing is kept in browser storage. */

export class StoreError extends Error { constructor(code, message = "") { super(message || code); this.code = code; } }

const call = async (action, body, extra = {}) => {
  const res = await fetch(`/api/onboarding?action=${action}`, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(30_000),
    headers: { "content-type": "application/json", "x-evergreen": "1" }, body: JSON.stringify(body ?? {}), ...extra,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new StoreError(out.error ?? "server", out.message);
  return out;
};

export function serverStore(token) {
  return {
    async open() {
      const out = await call("open", { token });
      if (!out.active) throw new StoreError("link");
      token = undefined; // the session cookie takes over
      return out;
    },
    save: (body) => call("save", body),
    submit: (body) => call("submit", body),
    updateFile: (id, { kind }) => call("kind", { id, kind }),
    removeFile: (id) => call("remove", { id }),
    // XMLHttpRequest, because fetch cannot report upload progress.
    upload: (file, category, onProgress) => new Promise((done, fail) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/onboarding?action=upload");
      xhr.timeout = 120_000;
      xhr.setRequestHeader("content-type", "application/octet-stream");
      xhr.setRequestHeader("x-evergreen", "1");
      xhr.setRequestHeader("x-file-category", category);
      xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress((e.loaded / e.total) * 95); };
      xhr.onload = () => {
        let out = {};
        try { out = JSON.parse(xhr.responseText); } catch { /* handled below */ }
        if (xhr.status === 200 && out.id) done({ id: out.id }); else fail(new StoreError(out.error ?? "server", out.message));
      };
      xhr.onerror = xhr.ontimeout = () => fail(new StoreError("network"));
      xhr.send(file);
    }),
  };
}
