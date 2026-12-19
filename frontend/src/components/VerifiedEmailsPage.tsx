import { useContext, useState } from "react";
import { Search, ShieldCheck, ShieldX, X } from "lucide-react";
import { emailVerifications, type VerificationChanges, type VerificationMap } from "../api";
import { EmailAddress, VerificationContext } from "./EmailAddress";

const fields = [
  { key: "verified", label: "Verified", Icon: ShieldCheck, color: "text-emerald-700" },
  { key: "unverified", label: "Unverified", Icon: ShieldX, color: "text-red-600" },
] as const;

function parseAddresses(text: string) {
  return [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
}

interface Props {
  onChange: (labels: VerificationMap) => void;
  onNotify: (message: string) => void;
}

export function VerifiedEmailsPage({ onChange, onNotify }: Props) {
  const labels = useContext(VerificationContext);
  const [draft, setDraft] = useState({ verified: "", unverified: "" });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changes = {
    verified: parseAddresses(draft.verified),
    unverified: parseAddresses(draft.unverified),
  };
  const count = changes.verified.length + changes.unverified.length;
  const entries = Object.entries(labels).sort(([a], [b]) => a.localeCompare(b));
  const matches = entries.filter(([email, status]) =>
    (filter === "all" || status === filter) && email.includes(query.trim().toLowerCase())
  );

  async function save(update: VerificationChanges, message: string, reset = false) {
    setBusy(true);
    setError("");
    try {
      onChange(await emailVerifications(update));
      if (reset) setDraft({ verified: "", unverified: "" });
      onNotify(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save email statuses.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Verified Emails</h1>
        <p className="mt-1 text-sm text-slate-500">
          Mark addresses manually across all batches. Unmarked emails have no shield.
        </p>
      </div>
      <form className="rounded-2xl bg-white p-5 shadow-card" onSubmit={event => {
        event.preventDefault();
        void save(changes, `Saved ${count} email ${count === 1 ? "status" : "statuses"}`, true);
      }}>
        <div className="grid gap-5 sm:grid-cols-2">
          {fields.map(({ key, label, Icon, color }) => (
            <label key={key}>
              <span className={`mb-2 flex items-center gap-2 text-sm font-semibold ${color}`}>
                <Icon className="h-5 w-5" /> {label}
                <span className="ml-auto text-xs font-medium">{changes[key].length}</span>
              </span>
              <textarea className="input-apple resize-y" rows={6} spellCheck={false}
                aria-label={label} value={draft[key]} disabled={busy}
                placeholder="Type or paste email addresses"
                onChange={event => {
                  setDraft({ ...draft, [key]: event.target.value });
                  setError("");
                }} />
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">Separate addresses with spaces, commas, semicolons or new lines. Duplicates count once.</p>
          <button disabled={busy || !count} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? "Saving…" : "Save statuses"}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 break-words text-sm text-red-600">{error}</p>}
      </form>
      <section className="rounded-2xl bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto font-semibold">Saved addresses ({entries.length})</h2>
          <div className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <input type="search" aria-label="Search saved emails" className="input-apple !pl-9"
              placeholder="Search emails" value={query} onChange={event => setQuery(event.target.value)} />
          </div>
          <select aria-label="Filter by status" className="input-apple !w-auto" value={filter}
            onChange={event => setFilter(event.target.value)}>
            <option value="all">All statuses</option>
            {fields.map(({ key, label }) => (
              <option key={key} value={key}>{label} ({entries.filter(([, status]) => status === key).length})</option>
            ))}
          </select>
        </div>
        <ul className="mt-4 max-h-96 divide-y divide-slate-100 overflow-auto">
          {matches.map(([email, status]) => (
            <li key={email} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="mr-auto break-all"><EmailAddress email={email} /></span>
              <select disabled={busy} aria-label={`Status for ${email}`} value={status}
                className={`rounded-lg border border-slate-200 bg-white p-1.5 text-xs font-medium ${status === "verified" ? "text-emerald-700" : "text-red-600"}`}
                onChange={event => void save({ [event.target.value]: [email] }, "Email status updated")}>
                {fields.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              </select>
              <button disabled={busy} title="Clear status" aria-label={`Clear status for ${email}`}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => void save({ clear: [email] }, "Shield removed")}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        {!matches.length && <p className="py-6 text-center text-sm text-slate-500">
          {entries.length ? "No matching addresses." : "Saved addresses will appear here."}
        </p>}
      </section>
    </div>
  );
}
