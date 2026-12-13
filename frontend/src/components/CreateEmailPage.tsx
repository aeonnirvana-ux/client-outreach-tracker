import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Mail,
  Pencil,
  Search,
  Sparkles,
} from "lucide-react";
import { BatchRecord, ClientRecord } from "../types";
import { getDemoAppBadgeClasses, getStatusSelectClasses } from "../utils";
import { EditClientDrawer } from "./EditClientDrawer";

interface CreateEmailPageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

const GMAIL_ACCOUNT = "aeonnirvana@gmail.com";
const SUBJECT_STORAGE_KEY = "outreach_email_default_subject";
const BODY_STORAGE_KEY = "outreach_email_default_body";

function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.includes("@") && trimmed.includes(".");
}

function applyTemplate(text: string, client: ClientRecord): string {
  return text
    .replace(/\{client_name\}/gi, client.client_name)
    .replace(/\{company_name\}/gi, client.company_name)
    .replace(/\{demo_app\}/gi, client.demo_app_sent);
}

function buildGmailComposeUrl(
  client: ClientRecord,
  subjectTemplate: string,
  bodyTemplate: string
): string {
  const params = new URLSearchParams();
  params.set("authuser", GMAIL_ACCOUNT);
  params.set("view", "cm");
  params.set("fs", "1");
  params.set("to", client.client_email.trim());
  if (client.cc_email && client.cc_email.trim()) {
    params.set("cc", client.cc_email.trim());
  }
  if (client.bcc_email && client.bcc_email.trim()) {
    params.set("bcc", client.bcc_email.trim());
  }
  const subject = applyTemplate(subjectTemplate.trim(), client);
  if (subject) {
    params.set("su", subject);
  }
  const body = applyTemplate(bodyTemplate.trim(), client);
  if (body) {
    params.set("body", body);
  }
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export const CreateEmailPage: React.FC<CreateEmailPageProps> = ({
  clients,
  batches,
  onClientUpdated,
  onNotify,
}) => {
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [showTemplate, setShowTemplate] = useState(false);

  const [subjectTemplate, setSubjectTemplate] = useState<string>(() => {
    try {
      return window.localStorage.getItem(SUBJECT_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [bodyTemplate, setBodyTemplate] = useState<string>(() => {
    try {
      return window.localStorage.getItem(BODY_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });

  const handleSubjectChange = (val: string) => {
    setSubjectTemplate(val);
    try {
      window.localStorage.setItem(SUBJECT_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const handleBodyChange = (val: string) => {
    setBodyTemplate(val);
    try {
      window.localStorage.setItem(BODY_STORAGE_KEY, val);
    } catch {
      // ignore
    }
  };

  const { readyClients, missingEmailClients } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const ready: ClientRecord[] = [];
    const missing: ClientRecord[] = [];

    for (const client of clients) {
      if (batchFilter !== "all" && String(client.batch_id) !== batchFilter) {
        continue;
      }
      if (q) {
        const match =
          client.company_name.toLowerCase().includes(q) ||
          client.client_name.toLowerCase().includes(q) ||
          client.client_email.toLowerCase().includes(q) ||
          (client.cc_email || "").toLowerCase().includes(q) ||
          (client.bcc_email || "").toLowerCase().includes(q);
        if (!match) continue;
      }

      if (isValidEmail(client.client_email)) {
        ready.push(client);
      } else {
        missing.push(client);
      }
    }

    return { readyClients: ready, missingEmailClients: missing };
  }, [clients, search, batchFilter]);

  const draftsUrl = `https://mail.google.com/mail/?authuser=${encodeURIComponent(
    GMAIL_ACCOUNT
  )}#drafts`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Create Email
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-600/15">
              <Mail className="h-3.5 w-3.5" />
              {GMAIL_ACCOUNT}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Click <strong>Create Email</strong> on any client to open Gmail compose with To, CC, and BCC pre-filled (auto-saved to your Drafts).
          </p>
        </div>

        <a
          href={draftsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
        >
          Open Gmail Drafts
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Optional Default Subject & Body Template */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
        <button
          type="button"
          onClick={() => setShowTemplate((prev) => !prev)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left transition hover:bg-slate-50/80"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div>
              <span className="text-xs font-semibold text-slate-800">
                Optional Subject & Message Template
              </span>
              <span className="ml-2 text-xs text-slate-400">
                {subjectTemplate || bodyTemplate
                  ? "Active — auto-fills on click"
                  : "Leave blank to compose from scratch"}
              </span>
            </div>
          </div>
          {showTemplate ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showTemplate && (
          <div className="space-y-4 border-t border-slate-100 bg-slate-50/40 px-5 py-4">
            <p className="text-[11px] text-slate-500">
              Placeholders supported:{" "}
              <code className="rounded bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                {"{client_name}"}
              </code>{" "}
              <code className="rounded bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                {"{company_name}"}
              </code>{" "}
              <code className="rounded bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                {"{demo_app}"}
              </code>
            </p>
            <div>
              <label className="label-apple">Default Subject</label>
              <input
                type="text"
                value={subjectTemplate}
                onChange={(e) => handleSubjectChange(e.target.value)}
                placeholder="e.g. Quick demo of {demo_app} for {company_name}"
                className="input-apple"
              />
            </div>
            <div>
              <label className="label-apple">Default Message Body</label>
              <textarea
                rows={3}
                value={bodyTemplate}
                onChange={(e) => handleBodyChange(e.target.value)}
                placeholder="Hi {client_name}, ..."
                className="input-apple resize-y"
              />
            </div>
          </div>
        )}
      </div>

      {/* Main Clients with Valid Emails List */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
        {/* Search & Batch Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-[230px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company, client, or email..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <select
              aria-label="Filter by batch"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            >
              <option value="all">All Batches ({clients.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.name} ({b.client_count})
                </option>
              ))}
            </select>

            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/15">
              {readyClients.length} ready
            </span>
          </div>
        </div>

        {/* Ready Clients Rows */}
        {readyClients.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-slate-700">
              No clients with a valid email match your filter
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Add a valid email address to any client to see them here with 1-click Gmail compose.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {readyClients.map((client) => {
              const composeUrl = buildGmailComposeUrl(
                client,
                subjectTemplate,
                bodyTemplate
              );

              return (
                <div
                  key={client.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-slate-50/80"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">
                        {client.company_name}
                      </span>
                      <span className="text-xs text-slate-500">
                        · {client.client_name}
                      </span>
                      {client.batch_name && (
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          {client.batch_name}
                        </span>
                      )}
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${getDemoAppBadgeClasses(
                          client.demo_app_sent
                        )}`}
                      >
                        {client.demo_app_sent}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${getStatusSelectClasses(
                          client.status
                        )}`}
                      >
                        {client.status}
                      </span>
                    </div>

                    {/* Email Details: To, CC, BCC */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="text-slate-700">
                        <span className="font-semibold text-slate-400">To: </span>
                        {client.client_email}
                      </span>
                      {client.cc_email && (
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-400">CC: </span>
                          {client.cc_email}
                        </span>
                      )}
                      {client.bcc_email && (
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-400">BCC: </span>
                          {client.bcc_email}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingClient(client)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                      title="Edit To / CC / BCC"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    <a
                      href={composeUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() =>
                        onNotify(
                          `Opened Gmail draft for ${client.company_name}`,
                          "success"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600 active:scale-[0.99]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Create Email
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Missing Email Section (if any) */}
      {missingEmailClients.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-amber-200/80 bg-amber-50/40">
          <div className="flex items-center justify-between border-b border-amber-200/60 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              Missing or Invalid Email ({missingEmailClients.length})
            </div>
            <span className="text-[11px] text-amber-700/80">
              Add an email to enable 1-click Gmail compose
            </span>
          </div>
          <div className="divide-y divide-amber-200/40">
            {missingEmailClients.map((client) => (
              <div
                key={client.id}
                className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">
                    {client.company_name}
                  </span>{" "}
                  <span className="text-slate-500">· {client.client_name}</span>
                  {client.client_email && (
                    <span className="ml-2 text-amber-700">
                      ({client.client_email})
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingClient(client)}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-50"
                >
                  + Add Email
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit Drawer for quick To/CC/BCC editing */}
      <EditClientDrawer
        client={editingClient}
        batches={batches}
        onClose={() => setEditingClient(null)}
        onSaved={onClientUpdated}
        onNotify={onNotify}
      />
    </div>
  );
};
