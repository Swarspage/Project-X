// All calls go to /api/... and are proxied to the backend by Vite (see vite.config.js).

async function request(path, options) {
  const res = await fetch(path, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(data?.error || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

const json = (body) => ({
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  listSubmissions: ({ status, page = 1, limit = 20 }) => {
    const q = new URLSearchParams({ page, limit });
    if (status) q.set("status", status);
    return request(`/api/submissions?${q}`);
  },

  upload: (file) => {
    const form = new FormData();
    form.append("file", file);
    form.append("source_channel", "scan");
    return request("/api/documents", { method: "POST", body: form });
  },

  extract: (id) =>
    request(`/api/submissions/${id}/extract`, { method: "POST" }),

  getSubmission: (id) => request(`/api/submissions/${id}`),

  // changes: [{ key, value? }]. A key without value confirms the AI value.
  updateFields: (id, changes) =>
    request(`/api/submissions/${id}/fields`, {
      method: "PATCH",
      ...json({ changes }),
    }),

  approve: (id) =>
    request(`/api/submissions/${id}/approve`, { method: "POST" }),
};
