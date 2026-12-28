import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";

const SECTION_TITLES = {
  A: "A. Primary insured",
  B: "B. Insurance history",
  C: "C. Insured person hospitalised",
  D: "D. Hospitalization",
  E: "E. Details of claim",
  F: "F. Bills enclosed",
};

// The value shown for a field before any unsaved edit
const savedValue = (f) => f.corrected_value ?? f.raw_value ?? "";

// A select that keeps an unexpected value visible instead of hiding it
function Select({ value, options, disabled, onChange, className }) {
  const known = value === "" || options.includes(value);
  return (
    <select
      className={className}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">(blank)</option>
      {!known && <option value={value}>{value} (not a valid option)</option>}
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

function FieldInput({ field, value, disabled, onChange }) {
  const base = "w-full rounded border px-2 py-1 text-sm disabled:bg-gray-100";

  if (field.type === "yes_no") {
    return (
      <Select
        className={base}
        value={value}
        options={["yes", "no"]}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }
  if (field.type === "checkbox") {
    return (
      <Select
        className={base}
        value={value}
        options={["checked", "unchecked"]}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }
  if (field.type === "choice") {
    return (
      <Select
        className={base}
        value={value}
        options={field.options}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }
  if (field.type === "multi_choice") {
    const selected = value ? value.split(",").map((s) => s.trim()) : [];
    return (
      <div className="flex flex-wrap gap-3">
        {field.options.map((o) => (
          <label key={o} className="text-sm">
            <input
              type="checkbox"
              checked={selected.includes(o)}
              disabled={disabled}
              onChange={(e) => {
                const next = e.target.checked
                  ? [...selected, o]
                  : selected.filter((s) => s !== o);
                onChange(
                  field.options.filter((x) => next.includes(x)).join(", "),
                );
              }}
            />{" "}
            {o}
          </label>
        ))}
      </div>
    );
  }
  return (
    <input
      className={base}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export default function ReviewPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState({}); // key -> edited value, not saved yet
  const [confirmed, setConfirmed] = useState(new Set()); // keys confirmed, not saved yet
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const load = useCallback(async () => {
    try {
      setDetail(await api.getSubmission(id));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const fields = detail?.fields ?? [];
  const locked = detail ? detail.submission.status !== "needs_review" : true;

  // A highlighted field is "to check" until it is saved as reviewed, edited or confirmed
  const needsCheck = (f) =>
    f.flag === "unclear" &&
    !f.reviewed_at &&
    !(f.key in draft) &&
    !confirmed.has(f.key);

  const flaggedTotal = fields.filter((f) => f.flag === "unclear").length;
  const pending = fields.filter(needsCheck).length;
  const unsaved = new Set([...Object.keys(draft), ...confirmed]).size;

  const sections = useMemo(() => {
    const visible = onlyFlagged
      ? fields.filter((f) => f.flag === "unclear")
      : fields;
    const groups = {};
    for (const f of visible) (groups[f.section] ||= []).push(f);
    return groups;
  }, [fields, onlyFlagged]);

  function setValue(f, value) {
    setDraft((d) => {
      const next = { ...d };
      if (value === savedValue(f)) delete next[f.key];
      else next[f.key] = value;
      return next;
    });
  }

  function confirmField(f) {
    setConfirmed((prev) => new Set(prev).add(f.key));
  }

  async function save() {
    const keys = [...new Set([...Object.keys(draft), ...confirmed])];
    if (keys.length === 0) return true;
    const changes = keys.map((key) =>
      key in draft ? { key, value: draft[key] } : { key },
    );

    setBusy(true);
    setMessage(null);
    try {
      await api.updateFields(id, changes);
      setDraft({});
      setConfirmed(new Set());
      await load();
      setMessage({ type: "ok", text: "Saved." });
      return true;
    } catch (err) {
      setMessage({ type: "error", text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!window.confirm("Approve this form and write it to the final table?"))
      return;
    if (!(await save())) return;
    setBusy(true);
    try {
      await api.approve(id);
      navigate("/");
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <p className="text-red-700">{error}</p>
        <Link className="text-blue-600 underline" to="/">
          Back to list
        </Link>
      </div>
    );
  }
  if (!detail) return <p className="p-6">Loading...</p>;

  const { submission, document } = detail;
  const notReady = !["needs_review", "approved"].includes(submission.status);

  return (
    <div className="p-4">
      <div className="sticky top-0 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-4 border-b bg-white px-4 py-3">
        <Link className="text-blue-600 underline" to="/">
          Back
        </Link>
        <h1 className="text-lg font-semibold">{submission.claim_id}</h1>
        <span className="rounded bg-gray-100 px-2 py-1 text-xs">
          {submission.status}
        </span>

        {!notReady && (
          <>
            <span className="text-sm text-gray-700">
              Flagged fields checked: {flaggedTotal - pending} of {flaggedTotal}
            </span>
            <label className="text-sm">
              <input
                type="checkbox"
                checked={onlyFlagged}
                onChange={(e) => setOnlyFlagged(e.target.checked)}
              />{" "}
              Only flagged
            </label>
          </>
        )}

        {!locked && (
          <div className="ml-auto flex gap-2">
            <button
              className="rounded border px-3 py-1 text-sm disabled:opacity-50"
              disabled={busy || unsaved === 0}
              onClick={save}
            >
              Save changes{unsaved > 0 ? ` (${unsaved})` : ""}
            </button>
            <button
              className="rounded bg-green-600 px-3 py-1 text-sm text-white disabled:opacity-50"
              disabled={busy || pending > 0}
              title={
                pending > 0 ? `${pending} flagged fields still to check` : ""
              }
              onClick={approve}
            >
              Approve
            </button>
          </div>
        )}
      </div>

      {message && (
        <p
          className={`mb-4 rounded p-3 text-sm ${
            message.type === "error"
              ? "bg-red-50 text-red-700"
              : "bg-green-50 text-green-700"
          }`}
        >
          {message.text}
        </p>
      )}

      {notReady && (
        <p className="rounded bg-amber-50 p-3 text-sm text-amber-800">
          This submission is {submission.status}. It has no extracted fields to
          review yet.
          {submission.failure_reason
            ? ` Reason: ${submission.failure_reason}`
            : ""}
        </p>
      )}

      {!notReady && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="sticky top-20 h-[calc(100vh-6rem)] self-start overflow-auto rounded border bg-gray-50">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b bg-white p-2 text-sm">
              <button
                className="rounded border px-2"
                onClick={() => setZoom((z) => Math.max(50, z - 25))}
              >
                -
              </button>
              <span>{zoom}%</span>
              <button
                className="rounded border px-2"
                onClick={() => setZoom((z) => Math.min(300, z + 25))}
              >
                +
              </button>
            </div>
            {document.mime_type === "application/pdf" ? (
              <iframe
                title="Scanned form"
                src={document.file_url}
                className="h-full w-full"
              />
            ) : (
              <img
                src={document.file_url}
                alt="Scanned form"
                style={{ width: `${zoom}%`, maxWidth: "none" }}
              />
            )}
          </div>

          <div className="space-y-6">
            {Object.keys(sections)
              .sort()
              .map((section) => (
                <section key={section}>
                  <h2 className="mb-2 text-base font-semibold">
                    {SECTION_TITLES[section]}
                  </h2>
                  <div className="space-y-2">
                    {sections[section].map((f) => {
                      const value =
                        f.key in draft ? draft[f.key] : savedValue(f);
                      const changedFromAI = value !== (f.raw_value ?? "");
                      const check = needsCheck(f);
                      const done = f.flag === "unclear" && !check;

                      return (
                        <div
                          key={f.key}
                          className={`rounded border p-3 ${
                            check
                              ? "border-amber-400 bg-amber-50"
                              : "border-gray-200 bg-white"
                          }`}
                        >
                          <div className="mb-1 flex items-start justify-between gap-2">
                            <span className="text-sm font-medium">
                              {f.label}
                            </span>
                            {check && (
                              <span className="text-xs text-amber-700">
                                check
                              </span>
                            )}
                            {done && (
                              <span className="text-xs text-green-700">
                                checked
                              </span>
                            )}
                          </div>

                          <FieldInput
                            field={f}
                            value={value}
                            disabled={locked || busy}
                            onChange={(v) => setValue(f, v)}
                          />

                          {changedFromAI && (
                            <p className="mt-1 text-xs text-gray-500">
                              AI read: {f.raw_value ?? "(blank)"}
                            </p>
                          )}
                          {check && !locked && (
                            <button
                              className="mt-2 rounded border px-2 py-1 text-xs hover:bg-white"
                              onClick={() => confirmField(f)}
                            >
                              Looks correct
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
