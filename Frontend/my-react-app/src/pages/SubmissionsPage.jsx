import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";

const STATUSES = [
  "",
  "uploaded",
  "processing",
  "needs_review",
  "approved",
  "failed",
];

const BADGE = {
  uploaded: "bg-gray-100 text-gray-700",
  processing: "bg-blue-100 text-blue-700",
  needs_review: "bg-amber-100 text-amber-800",
  approved: "bg-green-100 text-green-700",
  failed: "bg-red-100 text-red-700",
};

export default function SubmissionsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { type: "error" | "ok", text }
  const [uploading, setUploading] = useState(false);
  const [extractingId, setExtractingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.listSubmissions({ status, page }));
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleUpload(e) {
    const file = e.target.files[0];
    e.target.value = ""; // lets the same file be chosen again
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const result = await api.upload(file);
      setMessage({
        type: "ok",
        text: `Uploaded as ${result.claim_id}. Click Extract to read it.`,
      });
      setPage(1);
      await load();
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setUploading(false);
    }
  }

  async function handleExtract(id) {
    setExtractingId(id);
    setMessage(null);
    try {
      const result = await api.extract(id);
      setMessage({
        type: "ok",
        text: `${result.claim_id} extracted. Ready for review.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err.data?.reason
          ? `${err.message}: ${err.data.reason}`
          : err.message,
      });
    } finally {
      setExtractingId(null);
      await load();
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.limit));

  return (
    <div className="mx-auto max-w-5xl p-6">
      <h1 className="text-2xl font-semibold">Claim submissions</h1>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <label className="cursor-pointer rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-700">
          {uploading ? "Uploading..." : "Upload form"}
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className="hidden"
            onChange={handleUpload}
            disabled={uploading}
          />
        </label>

        <label className="text-sm">
          Status{" "}
          <select
            className="rounded border px-2 py-1"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s || "all"}
              </option>
            ))}
          </select>
        </label>

        <button className="text-sm underline" onClick={load}>
          Refresh
        </button>
      </div>

      {message && (
        <p
          className={`mt-4 rounded p-3 text-sm ${
            message.type === "error"
              ? "bg-red-50 text-red-700"
              : "bg-green-50 text-green-700"
          }`}
        >
          {message.text}
        </p>
      )}

      <div className="mt-6 overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="p-3">Claim ID</th>
              <th className="p-3">Policy no.</th>
              <th className="p-3">File</th>
              <th className="p-3">Status</th>
              <th className="p-3">To check</th>
              <th className="p-3">Created</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td className="p-3 text-gray-500" colSpan={7}>
                  Loading...
                </td>
              </tr>
            )}
            {!loading && data.items.length === 0 && (
              <tr>
                <td className="p-3 text-gray-500" colSpan={7}>
                  No submissions. Upload a form to start.
                </td>
              </tr>
            )}
            {!loading &&
              data.items.map((s) => (
                <tr key={s.id} className="border-t">
                  <td className="p-3 font-medium">{s.claim_id}</td>
                  <td className="p-3">{s.policy_no || "-"}</td>
                  <td className="p-3">{s.original_filename}</td>
                  <td className="p-3">
                    <span
                      className={`rounded px-2 py-1 text-xs ${BADGE[s.status]}`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="p-3">
                    {s.status === "needs_review" ? s.unclear_count : "-"}
                  </td>
                  <td className="p-3">
                    {new Date(s.created_at).toLocaleString()}
                  </td>
                  <td className="p-3 text-right">
                    {(s.status === "uploaded" || s.status === "failed") && (
                      <button
                        className="rounded border px-3 py-1 hover:bg-gray-50 disabled:opacity-50"
                        disabled={extractingId !== null}
                        onClick={() => handleExtract(s.id)}
                      >
                        {extractingId === s.id
                          ? "Extracting (up to 1 min)..."
                          : "Extract"}
                      </button>
                    )}
                    {(s.status === "needs_review" ||
                      s.status === "approved") && (
                      <Link
                        className="text-blue-600 underline"
                        to={`/submissions/${s.id}`}
                      >
                        {s.status === "approved" ? "View" : "Review"}
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center gap-4 text-sm">
        <button
          className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <span>
          Page {page} of {pages} ({data.total} total)
        </span>
        <button
          className="rounded border px-3 py-1 disabled:opacity-50"
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
