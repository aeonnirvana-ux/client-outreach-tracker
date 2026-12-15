import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileEdit,
  Linkedin,
  Mail,
  MailPlus,
  MoreVertical,
  Pencil,
  Search,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { BatchRecord, ClientRecord, ClientStatus } from "../types";
import { deleteClient, updateClient } from "../api";
import {
  formatShortDate,
  formatTime12h,
  getDemoAppBadgeClasses,
  getStatusSelectClasses,
} from "../utils";
import { EditClientDrawer } from "./EditClientDrawer";

interface CreateEmailPageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onClientDeleted: (id: number) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type EmailSubTab = "not_created" | "created_scheduled" | "already_sent";

const GMAIL_ACCOUNT = "aeonnirvana@gmail.com";
const SUBJECT_STORAGE_KEY = "outreach_email_default_subject";
const BODY_STORAGE_KEY = "outreach_email_default_body";

const SENT_STATUSES = new Set<ClientStatus>([
  "Sent",
  "Followed Up",
  "Replied",
  "Demo Booked",
  "Proposal Sent",
  "Accepted",
]);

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
  onClientDeleted,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<EmailSubTab>("not_created");
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<number | null>(null);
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

  // Only active (non-archived) email-channel, non-declined clients belong in Create Email
  const emailOnlyClients = useMemo(
    () =>
      clients.filter(
        (c) =>
          !c.is_archived &&
          (c.channel || "email") === "email" &&
          c.status !== "Declined"
      ),
    [clients]
  );

  const handleArchive = async (client: ClientRecord) => {
    try {
      const updated = await updateClient(client.id, { is_archived: true });
      onClientUpdated(updated);
      setOpenRowMenuId(null);
      onNotify(`Archived ${client.company_name}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to archive client.",
        "error"
      );
    }
  };

  const handleMoveToLinkedIn = async (client: ClientRecord) => {
    try {
      const updated = await updateClient(client.id, { channel: "linkedin" });
      onClientUpdated(updated);
      setOpenRowMenuId(null);
      onNotify(`Moved ${client.company_name} to LinkedIn Outreach`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to move client.",
        "error"
      );
    }
  };

  const handleDelete = async (client: ClientRecord) => {
    if (!window.confirm(`Delete ${client.company_name} (${client.client_name})?`))
      return;
    try {
      await deleteClient(client.id);
      onClientDeleted(client.id);
      setOpenRowMenuId(null);
      onNotify(`Deleted ${client.company_name}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete client.",
        "error"
      );
    }
  };

  const tabBuckets = useMemo(() => {
    const notCreated: ClientRecord[] = [];
    const createdScheduled: ClientRecord[] = [];
    const alreadySent: ClientRecord[] = [];
    const missingEmail: ClientRecord[] = [];

    for (const c of emailOnlyClients) {
      if (!isValidEmail(c.client_email)) {
        missingEmail.push(c);
        continue;
      }
      if (c.status === "Client Logged") {
        notCreated.push(c);
      } else if (c.status === "Drafted" || c.status === "Scheduled") {
        createdScheduled.push(c);
      } else if (SENT_STATUSES.has(c.status)) {
        alreadySent.push(c);
      }
    }

    return { notCreated, createdScheduled, alreadySent, missingEmail };
  }, [emailOnlyClients]);

  const visibleClients = useMemo(() => {
    const source =
      subTab === "not_created"
        ? tabBuckets.notCreated
        : subTab === "created_scheduled"
        ? tabBuckets.createdScheduled
        : tabBuckets.alreadySent;

    const q = search.trim().toLowerCase();
    return source.filter((client) => {
      if (batchFilter !== "all" && String(client.batch_id) !== batchFilter) {
        return false;
      }
      if (!q) return true;
      return (
        client.company_name.toLowerCase().includes(q) ||
        client.client_name.toLowerCase().includes(q) ||
        client.client_email.toLowerCase().includes(q) ||
        (client.cc_email || "").toLowerCase().includes(q) ||
        (client.bcc_email || "").toLowerCase().includes(q)
      );
    });
  }, [tabBuckets, subTab, search, batchFilter]);

  const visibleMissingEmails = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tabBuckets.missingEmail.filter((client) => {
      if (batchFilter !== "all" && String(client.batch_id) !== batchFilter) {
        return false;
      }
      if (!q) return true;
      return (
        client.company_name.toLowerCase().includes(q) ||
        client.client_name.toLowerCase().includes(q) ||
        client.client_email.toLowerCase().includes(q)
      );
    });
  }, [tabBuckets.missingEmail, batchFilter, search]);

  const activeBatchLabel =
    batchFilter === "all"
      ? "All Batches"
      : batches.find((b) => String(b.id) === batchFilter)?.name || "Selected Batch";

  const draftsUrl = `https://mail.google.com/mail/?authuser=${encodeURIComponent(
    GMAIL_ACCOUNT
  )}#drafts`;

  const cards: {
    id: EmailSubTab;
    title: string;
    subtitle: string;
    count: number;
    icon: React.ReactNode;
    activeClass: string;
    badgeClass: string;
  }[] = [
    {
      id: "not_created",
      title: "Non-Created Emails",
      subtitle: "Clients logged & ready for their first email",
      count: tabBuckets.notCreated.length,
      icon: <MailPlus className="h-5 w-5" />,
      activeClass: "border-slate-900 bg-slate-900 text-white shadow-md",
      badgeClass: "bg-blue-50 text-blue-700",
    },
    {
      id: "created_scheduled",
      title: "Created & Scheduled Emails",
      subtitle: "Drafted or queued with scheduled date & time",
      count: tabBuckets.createdScheduled.length,
      icon: <FileEdit className="h-5 w-5" />,
      activeClass: "border-violet-700 bg-violet-700 text-white shadow-md",
      badgeClass: "bg-violet-50 text-violet-700",
    },
    {
      id: "already_sent",
      title: "Already Sent Emails",
      subtitle: "Sent outreach — compose quick follow-up emails",
      count: tabBuckets.alreadySent.length,
      icon: <Send className="h-5 w-5" />,
      activeClass: "border-emerald-700 bg-emerald-700 text-white shadow-md",
      badgeClass: "bg-emerald-50 text-emerald-700",
    },
  ];

  const actionLabel =
    subTab === "already_sent"
      ? "Follow-Up Email"
      : subTab === "created_scheduled"
      ? "Open Compose"
      : "Create Email";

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
            Choose a category card below to compose new outreach, review drafted/scheduled mails, or send follow-ups.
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

      {/* 3 Major Card Sub-Tabs */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {cards.map((card) => {
          const isActive = subTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setSubTab(card.id)}
              className={`flex flex-col justify-between rounded-2xl border p-5 text-left transition-all ${
                isActive
                  ? card.activeClass
                  : "border-slate-200/80 bg-white text-slate-900 shadow-card hover:border-slate-300"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                    isActive ? "bg-white/15 text-white" : card.badgeClass
                  }`}
                >
                  {card.icon}
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-bold ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-800"
                  }`}
                >
                  {card.count}
                </span>
              </div>
              <div className="mt-4">
                <div className="text-sm font-semibold">{card.title}</div>
                <p
                  className={`mt-0.5 text-xs ${
                    isActive ? "text-white/80" : "text-slate-500"
                  }`}
                >
                  {card.subtitle}
                </p>
              </div>
            </button>
          );
        })}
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

      {/* Active Sub-Tab Client List */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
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
              <option value="all">All Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.name}
                </option>
              ))}
            </select>

            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {visibleClients.length} shown
            </span>
          </div>
        </div>

        {visibleClients.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-slate-700">
              No emails in this section
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Switch to another card above or adjust your search/batch filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleClients.map((client) => {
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
                      {client.status === "Scheduled" &&
                        client.scheduled_email_date && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700">
                            <CalendarClock className="h-3 w-3" />
                            {formatShortDate(client.scheduled_email_date)}
                            {client.scheduled_email_time
                              ? ` · ${formatTime12h(client.scheduled_email_time)}`
                              : ""}
                          </span>
                        )}
                    </div>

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

                  <div className="flex shrink-0 items-center gap-2">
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
                      {actionLabel}
                    </a>

                    {/* Per-Client Three Vertical Dots (⋮) Menu */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenRowMenuId((prev) =>
                            prev === client.id ? null : client.id
                          )
                        }
                        className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                        title="Client actions"
                        aria-label={`Actions for ${client.company_name}`}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>

                      {openRowMenuId === client.id && (
                        <>
                          <div
                            className="fixed inset-0 z-20"
                            onClick={() => setOpenRowMenuId(null)}
                          />
                          <div className="absolute right-0 top-10 z-30 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingClient(client);
                                setOpenRowMenuId(null);
                              }}
                              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5 text-slate-500" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveToLinkedIn(client)}
                              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-[#0A66C2] transition hover:bg-sky-50"
                            >
                              <Linkedin className="h-3.5 w-3.5" />
                              Move to LinkedIn Outreach
                            </button>
                            <button
                              type="button"
                              onClick={() => handleArchive(client)}
                              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-amber-700 transition hover:bg-amber-50"
                            >
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </button>
                            <div className="my-1 border-t border-slate-100" />
                            <button
                              type="button"
                              onClick={() => handleDelete(client)}
                              className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Missing Email Section — respects selected Batch filter */}
      {visibleMissingEmails.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-amber-200/80 bg-amber-50/40">
          <div className="flex items-center justify-between border-b border-amber-200/60 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              Missing or Invalid Email
              {batchFilter !== "all" ? ` in ${activeBatchLabel}` : ""} (
              {visibleMissingEmails.length})
            </div>
            <span className="text-[11px] text-amber-700/80">
              Add an email to enable 1-click Gmail compose
            </span>
          </div>
          <div className="divide-y divide-amber-200/40">
            {visibleMissingEmails.map((client) => (
              <div
                key={client.id}
                className="flex items-center justify-between gap-3 px-5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-800">
                    {client.company_name}
                  </span>
                  <span className="text-slate-500">· {client.client_name}</span>
                  {batchFilter === "all" && client.batch_name && (
                    <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                      {client.batch_name}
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
