import { EmailAddress, EmailInput } from "./EmailAddress";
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
  Repeat,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { BatchRecord, ClientRecord, ClientStatus, FollowupStage } from "../types";
import { deleteClient, updateClient } from "../api";
import {
  formatShortDate,
  formatTime12h,
  getDemoAppBadgeClasses,
  getFollowupBadgeMeta,
  getStatusSelectClasses,
  getTomorrowIso,
  isScheduledTimeDue,
} from "../utils";
import { EditClientDrawer } from "./EditClientDrawer";
import { TimePicker12h } from "./TimePicker12h";

interface CreateEmailPageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onClientDeleted: (id: number) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type EmailSubTab =
  | "not_created"
  | "created_scheduled"
  | "already_sent"
  | "follow_ups";

type FollowUpInnerTab = "primary" | "secondary";
type CreatedScheduledInnerTab = "all" | "in_app_drafted" | "scheduled";

const SENDER_ACCOUNTS = [
  { email: "aeon@aeonnirvana.com", label: "Workspace" },
  { email: "aeonnirvana@gmail.com", label: "Gmail" },
] as const;
const SENDER_STORAGE_KEY = "outreach_active_sender_email";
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

function getGmailBaseUrl(accountEmail: string): string {
  const domain = (accountEmail.split("@")[1] || "").toLowerCase();
  // For Google Workspace custom domains (e.g. aeonnirvana.com), /a/<domain>/
  // forces Google to open ONLY that Workspace inbox instead of falling back to personal Gmail.
  if (domain && domain !== "gmail.com" && domain !== "googlemail.com") {
    return `https://mail.google.com/a/${encodeURIComponent(domain)}/`;
  }
  return "https://mail.google.com/mail/u/";
}

function buildGmailComposeUrl(opts: {
  fromAccount: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  body?: string;
}): string {
  const base = getGmailBaseUrl(opts.fromAccount);
  const params = new URLSearchParams();
  params.set("authuser", opts.fromAccount);
  params.set("view", "cm");
  params.set("fs", "1");
  params.set("to", opts.to.trim());
  if (opts.cc && opts.cc.trim()) params.set("cc", opts.cc.trim());
  if (opts.bcc && opts.bcc.trim()) params.set("bcc", opts.bcc.trim());
  if (opts.subject && opts.subject.trim()) params.set("su", opts.subject.trim());
  if (opts.body && opts.body.trim()) params.set("body", opts.body.trim());
  return `${base}?${params.toString()}`;
}

export const CreateEmailPage: React.FC<CreateEmailPageProps> = ({
  clients,
  batches,
  onClientUpdated,
  onClientDeleted,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<EmailSubTab>("not_created");
  const [activeSender, setActiveSender] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(SENDER_STORAGE_KEY);
      if (saved && SENDER_ACCOUNTS.some((a) => a.email === saved)) return saved;
    } catch {
      // ignore
    }
    return SENDER_ACCOUNTS[0].email;
  });

  const handleSelectSender = (email: string) => {
    setActiveSender(email);
    try {
      window.localStorage.setItem(SENDER_STORAGE_KEY, email);
    } catch {
      // ignore
    }
    onNotify(`Switched sender inbox to ${email}`, "success");
  };
  const [createdScheduledTab, setCreatedScheduledTab] =
    useState<CreatedScheduledInnerTab>("all");
  const [followUpTab, setFollowUpTab] = useState<FollowUpInnerTab>("primary");
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<number | null>(null);
  const [showTemplate, setShowTemplate] = useState(false);

  // Unified Email / Follow-up compose modal state
  // mode: "email" for regular Create Email tabs, "primary" | "secondary" for Follow-Up Studio
  const [composeTarget, setComposeTarget] = useState<{
    client: ClientRecord;
    mode: "email" | Exclude<FollowupStage, "">;
  } | null>(null);
  const [composeTo, setComposeTo] = useState("");
  const [composeCc, setComposeCc] = useState("");
  const [composeBcc, setComposeBcc] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [isSavingDraft, setIsSavingDraft] = useState(false);

  // Inline follow-up schedule state
  const [schedulingFuId, setSchedulingFuId] = useState<number | null>(null);
  const [fuDateDraft, setFuDateDraft] = useState("");
  const [fuTimeDraft, setFuTimeDraft] = useState("09:00");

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

  const tabBuckets = useMemo(() => {
    const notCreated: ClientRecord[] = [];
    const createdScheduled: ClientRecord[] = [];
    const inAppDrafted: ClientRecord[] = [];
    const scheduledOnly: ClientRecord[] = [];
    const alreadySent: ClientRecord[] = [];
    const missingEmail: ClientRecord[] = [];

    for (const c of emailOnlyClients) {
      if (!isValidEmail(c.client_email)) {
        missingEmail.push(c);
        continue;
      }
      const hasInAppDraft = Boolean(
        (c.email_draft_subject || "").trim() || (c.email_draft_body || "").trim()
      );
      if (c.status === "Client Logged") {
        if (hasInAppDraft) {
          createdScheduled.push(c);
          inAppDrafted.push(c);
        } else {
          notCreated.push(c);
        }
      } else if (c.status === "Drafted" || c.status === "Scheduled") {
        createdScheduled.push(c);
        if (c.status === "Drafted" && hasInAppDraft) {
          inAppDrafted.push(c);
        } else if (c.status === "Scheduled") {
          scheduledOnly.push(c);
        }
      } else if (SENT_STATUSES.has(c.status)) {
        alreadySent.push(c);
      }
    }

    // Secondary follow-up is EXCLUSIVELY for emails that were already followed up in Primary Follow Up
    const secondaryEligible = alreadySent.filter(
      (c) =>
        c.followup_stage === "primary" || c.followup_stage === "secondary"
    );

    return {
      notCreated,
      createdScheduled,
      inAppDrafted,
      scheduledOnly,
      alreadySent,
      secondaryEligible,
      missingEmail,
    };
  }, [emailOnlyClients]);

  const filterList = (source: ClientRecord[]) => {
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
  };

  const visibleClients = useMemo(() => {
    if (subTab === "follow_ups") {
      return filterList(
        followUpTab === "primary"
          ? tabBuckets.alreadySent
          : tabBuckets.secondaryEligible
      );
    }
    if (subTab === "created_scheduled") {
      const source =
        createdScheduledTab === "in_app_drafted"
          ? tabBuckets.inAppDrafted
          : createdScheduledTab === "scheduled"
          ? tabBuckets.scheduledOnly
          : tabBuckets.createdScheduled;
      return filterList(source);
    }
    const source =
      subTab === "not_created"
        ? tabBuckets.notCreated
        : tabBuckets.alreadySent;
    return filterList(source);
  }, [tabBuckets, subTab, createdScheduledTab, followUpTab, search, batchFilter]);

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

  const openEmailComposer = (client: ClientRecord) => {
    setComposeTarget({ client, mode: "email" });
    setComposeTo(client.client_email || "");
    setComposeCc(client.cc_email || "");
    setComposeBcc(client.bcc_email || "");
    // Prefer permanently saved in-app draft; fall back to optional template
    setComposeSubject(
      client.email_draft_subject ||
        applyTemplate(subjectTemplate.trim(), client)
    );
    setComposeBody(
      client.email_draft_body || applyTemplate(bodyTemplate.trim(), client)
    );
  };

  const openFollowUpComposer = (
    client: ClientRecord,
    stage: Exclude<FollowupStage, "">
  ) => {
    setComposeTarget({ client, mode: stage });
    setComposeTo(client.client_email || "");
    setComposeCc(client.cc_email || "");
    setComposeBcc(client.bcc_email || "");
    if (client.followup_draft_subject || client.followup_draft_body) {
      setComposeSubject(client.followup_draft_subject || "");
      setComposeBody(client.followup_draft_body || "");
    } else if (stage === "primary") {
      setComposeSubject(
        `Quick follow-up — ${client.demo_app_sent} for ${client.company_name}`
      );
      setComposeBody(
        `Hi ${client.client_name},\n\nJust following up on my previous note regarding ${client.demo_app_sent} for ${client.company_name}. Would love to hear your thoughts or share a quick walkthrough.\n\nBest regards,`
      );
    } else {
      setComposeSubject(
        `Checking back in — ${client.demo_app_sent} for ${client.company_name}`
      );
      setComposeBody(
        `Hi ${client.client_name},\n\nCircling back one more time in case my earlier emails got buried. Let me know if ${client.demo_app_sent} could be helpful for ${client.company_name} this quarter.\n\nBest regards,`
      );
    }
  };

  const handleSaveDraftOnly = async () => {
    if (!composeTarget) return;
    const { client, mode } = composeTarget;
    setIsSavingDraft(true);
    try {
      const hasDraftContent = Boolean(
        composeSubject.trim() || composeBody.trim()
      );
      const payload =
        mode === "email"
          ? {
              client_email: composeTo.trim(),
              cc_email: composeCc.trim(),
              bcc_email: composeBcc.trim(),
              email_draft_subject: composeSubject,
              email_draft_body: composeBody,
              ...(hasDraftContent && client.status === "Client Logged"
                ? { status: "Drafted" as ClientStatus }
                : {}),
            }
          : {
              client_email: composeTo.trim(),
              cc_email: composeCc.trim(),
              bcc_email: composeBcc.trim(),
              followup_stage: mode,
              followup_status: (client.followup_status || "Drafted") as
                | "Drafted"
                | "Scheduled"
                | "Sent",
              followup_draft_subject: composeSubject,
              followup_draft_body: composeBody,
            };

      const updated = await updateClient(client.id, payload);
      onClientUpdated(updated);
      onNotify(
        mode === "email" && hasDraftContent && client.status === "Client Logged"
          ? `Saved in-app draft for ${client.company_name} — status updated to Drafted`
          : `Saved draft in app for ${client.company_name} — ready whenever you need it`,
        "success"
      );
      setComposeTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to save draft.",
        "error"
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleCreateGmailDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTarget) return;
    const { client, mode } = composeTarget;
    setIsSavingDraft(true);
    try {
      const payload =
        mode === "email"
          ? {
              client_email: composeTo.trim(),
              cc_email: composeCc.trim(),
              bcc_email: composeBcc.trim(),
              email_draft_subject: composeSubject,
              email_draft_body: composeBody,
              ...(client.status === "Client Logged"
                ? { status: "Drafted" as ClientStatus }
                : {}),
            }
          : {
              client_email: composeTo.trim(),
              cc_email: composeCc.trim(),
              bcc_email: composeBcc.trim(),
              followup_stage: mode,
              followup_status: "Drafted" as const,
              followup_scheduled_date: null,
              followup_scheduled_time: null,
              followup_draft_subject: composeSubject,
              followup_draft_body: composeBody,
            };

      const updated = await updateClient(client.id, payload);
      onClientUpdated(updated);

      const url = buildGmailComposeUrl({
        fromAccount: activeSender,
        to: composeTo,
        cc: composeCc,
        bcc: composeBcc,
        subject: composeSubject,
        body: composeBody,
      });
      window.open(url, "_blank", "noopener,noreferrer");

      onNotify(
        mode === "email"
          ? `Saved & opened Gmail draft for ${client.company_name}`
          : `${mode === "primary" ? "Primary" : "Secondary"} follow-up saved & opened in Gmail Drafts`,
        "success"
      );
      setComposeTarget(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to create Gmail draft.",
        "error"
      );
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleSaveFollowUpSchedule = async (
    client: ClientRecord,
    dateVal: string | null,
    timeVal: string | null
  ) => {
    try {
      const stage: Exclude<FollowupStage, ""> =
        client.followup_stage === "secondary" ? "secondary" : "primary";
      const isDue = dateVal ? isScheduledTimeDue(dateVal, timeVal || "09:00") : false;
      const terminal = new Set<ClientStatus>([
        "Replied",
        "Demo Booked",
        "Proposal Sent",
        "Accepted",
        "Declined",
      ]);
      const updated = await updateClient(client.id, {
        followup_stage: stage,
        followup_status: dateVal ? (isDue ? "Sent" : "Scheduled") : "Drafted",
        followup_scheduled_date: dateVal,
        followup_scheduled_time: dateVal ? timeVal || "09:00" : null,
        ...(isDue && !terminal.has(client.status)
          ? { status: "Followed Up", date_sent: dateVal! }
          : {}),
      });
      onClientUpdated(updated);
      setSchedulingFuId(null);
      onNotify(
        dateVal
          ? isDue
            ? `${client.company_name} follow-up marked Sent`
            : `${client.company_name} follow-up scheduled for ${formatShortDate(
                dateVal
              )} · ${formatTime12h(timeVal || "09:00")}`
          : `Cleared follow-up schedule for ${client.company_name}`,
        "success"
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to schedule follow-up.",
        "error"
      );
    }
  };

  const handleArchive = async (client: ClientRecord) => {
    try {
      const updated = await updateClient(client.id, { is_archived: true });
      onClientUpdated(updated);
      setOpenRowMenuId(null);
      onNotify(`Archived ${client.company_name}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to archive.", "error");
    }
  };

  const handleMoveToLinkedIn = async (client: ClientRecord) => {
    try {
      const updated = await updateClient(client.id, { channel: "linkedin" });
      onClientUpdated(updated);
      setOpenRowMenuId(null);
      onNotify(`Moved ${client.company_name} to LinkedIn Outreach`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to move.", "error");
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
      onNotify(err instanceof Error ? err.message : "Failed to delete.", "error");
    }
  };

  const draftsUrl = `${getGmailBaseUrl(activeSender)}?authuser=${encodeURIComponent(
    activeSender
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
      subtitle: "Clients logged & ready for first email",
      count: tabBuckets.notCreated.length,
      icon: <MailPlus className="h-5 w-5" />,
      activeClass: "border-slate-900 bg-slate-900 text-white shadow-md",
      badgeClass: "bg-blue-50 text-blue-700",
    },
    {
      id: "created_scheduled",
      title: "Created & Scheduled",
      subtitle: "Drafted or queued with date & time",
      count: tabBuckets.createdScheduled.length,
      icon: <FileEdit className="h-5 w-5" />,
      activeClass: "border-violet-700 bg-violet-700 text-white shadow-md",
      badgeClass: "bg-violet-50 text-violet-700",
    },
    {
      id: "already_sent",
      title: "Already Sent Emails",
      subtitle: "Sent outreach history",
      count: tabBuckets.alreadySent.length,
      icon: <Send className="h-5 w-5" />,
      activeClass: "border-emerald-700 bg-emerald-700 text-white shadow-md",
      badgeClass: "bg-emerald-50 text-emerald-700",
    },
    {
      id: "follow_ups",
      title: "Create Follow Ups",
      subtitle: "Primary & Secondary follow-up studio",
      count: tabBuckets.alreadySent.length,
      icon: <Repeat className="h-5 w-5" />,
      activeClass: "border-amber-600 bg-amber-600 text-white shadow-md",
      badgeClass: "bg-amber-50 text-amber-700",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Create Email
            </h1>
            <div
              role="group"
              aria-label="Select sender email account"
              className="inline-flex flex-wrap items-center gap-1 rounded-2xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200/80"
            >
              {SENDER_ACCOUNTS.map((acct) => {
                const isSelected = activeSender === acct.email;
                return (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => handleSelectSender(acct.email)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium transition ${
                      isSelected
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    <span>{acct.email}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-slate-200/80 text-slate-500"
                      }`}
                    >
                      {acct.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Compose new outreach, manage scheduled mails, or launch Primary & Secondary Follow-Up drafts straight into Gmail.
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

      {/* 4 Major KPI Card Sub-Tabs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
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
                    isActive ? "text-white/85" : "text-slate-500"
                  }`}
                >
                  {card.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Optional Default Subject & Body Template (for regular email tabs) */}
      {subTab !== "follow_ups" && (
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
                Placeholders:{" "}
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
      )}

      {/* Main Content Window */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
        {/* Created & Scheduled Inner Window Header (All / In-App Drafted Emails / Scheduled) */}
        {subTab === "created_scheduled" && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-200/70 bg-violet-50/50 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-violet-950">
                Created & Scheduled Emails
              </h2>
              <p className="text-xs text-violet-800/80">
                In-app drafted emails automatically update to Drafted across the entire app and stay ready to send to Gmail anytime.
              </p>
            </div>

            <div className="inline-flex flex-wrap rounded-2xl bg-white p-1 shadow-sm ring-1 ring-violet-200">
              <button
                type="button"
                onClick={() => setCreatedScheduledTab("all")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  createdScheduledTab === "all"
                    ? "bg-violet-700 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    createdScheduledTab === "all"
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tabBuckets.createdScheduled.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedScheduledTab("in_app_drafted")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  createdScheduledTab === "in_app_drafted"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                In-App Drafted Emails
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    createdScheduledTab === "in_app_drafted"
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tabBuckets.inAppDrafted.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setCreatedScheduledTab("scheduled")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  createdScheduledTab === "scheduled"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Scheduled
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    createdScheduledTab === "scheduled"
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tabBuckets.scheduledOnly.length}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Follow-Up Inner Window Header (Primary vs Create Secondary Follow Up) */}
        {subTab === "follow_ups" && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/70 bg-amber-50/50 px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-amber-950">
                Follow-Up Studio
              </h2>
              <p className="text-xs text-amber-800/80">
                Create follow-up drafts in Gmail, then schedule their date & time manually — they automatically flip to Sent when the time hits.
              </p>
            </div>

            <div className="inline-flex rounded-2xl bg-white p-1 shadow-sm ring-1 ring-amber-200">
              <button
                type="button"
                onClick={() => setFollowUpTab("primary")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  followUpTab === "primary"
                    ? "bg-amber-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Primary Follow Up
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    followUpTab === "primary"
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tabBuckets.alreadySent.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFollowUpTab("secondary")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                  followUpTab === "secondary"
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Create Secondary Follow Up
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    followUpTab === "secondary"
                      ? "bg-white/25 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tabBuckets.secondaryEligible.length}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Search & Batch Filter Bar */}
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

        {/* Rows */}
        {visibleClients.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm font-medium text-slate-700">
              {subTab === "follow_ups" && followUpTab === "secondary"
                ? "No clients eligible for Secondary Follow Up yet"
                : "No emails in this section"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {subTab === "follow_ups" && followUpTab === "secondary"
                ? "Create a Primary Follow Up draft first — those clients will appear here automatically."
                : "Switch to another card above or adjust your search/batch filter."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleClients.map((client) => {
              const fuBadge = getFollowupBadgeMeta(client);
              const hasSavedEmailDraft = Boolean(
                (client.email_draft_subject || "").trim() ||
                  (client.email_draft_body || "").trim()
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
                      {fuBadge && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${fuBadge.classes}`}
                        >
                          <Repeat className="h-3 w-3" />
                          {fuBadge.label}
                          {fuBadge.sublabel ? ` · ${fuBadge.sublabel}` : ""}
                        </span>
                      )}
                      {subTab !== "follow_ups" && hasSavedEmailDraft && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-600/20"
                          title={
                            client.email_draft_subject
                              ? `Saved subject: ${client.email_draft_subject}`
                              : "Saved draft in app"
                          }
                        >
                          <Save className="h-3 w-3" />
                          Draft Saved in App
                        </span>
                      )}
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
                        <EmailAddress email={client.client_email} />
                      </span>
                      {client.cc_email && (
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-400">CC: </span>
                          <EmailAddress email={client.cc_email} />
                        </span>
                      )}
                      {client.bcc_email && (
                        <span className="text-slate-600">
                          <span className="font-semibold text-slate-400">BCC: </span>
                          <EmailAddress email={client.bcc_email} />
                        </span>
                      )}
                    </div>

                    {/* Inline Manual Follow-Up Scheduler inside Follow Ups tab */}
                    {subTab === "follow_ups" &&
                      client.followup_stage &&
                      schedulingFuId === client.id && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2.5">
                          <span className="text-[11px] font-semibold text-violet-800">
                            Schedule Follow-Up:
                          </span>
                          <input
                            type="date"
                            value={fuDateDraft}
                            onChange={(e) => setFuDateDraft(e.target.value)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                          />
                          <TimePicker12h
                            compact
                            value={fuTimeDraft}
                            onChange={setFuTimeDraft}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (fuDateDraft) {
                                handleSaveFollowUpSchedule(
                                  client,
                                  fuDateDraft,
                                  fuTimeDraft
                                );
                              }
                            }}
                            className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setSchedulingFuId(null)}
                            className="rounded-lg p-1 text-slate-400 hover:bg-white"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                  </div>

                  {/* Right Actions */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {subTab === "follow_ups" ? (
                      <>
                        {client.followup_stage && (
                          <button
                            type="button"
                            onClick={() => {
                              setSchedulingFuId(client.id);
                              setFuDateDraft(
                                client.followup_scheduled_date || getTomorrowIso()
                              );
                              setFuTimeDraft(
                                client.followup_scheduled_time || "09:00"
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-100"
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            {client.followup_status === "Scheduled"
                              ? "Reschedule"
                              : "Schedule Time"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openFollowUpComposer(
                              client,
                              followUpTab === "secondary" ? "secondary" : "primary"
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition active:scale-[0.99] ${
                            followUpTab === "secondary"
                              ? "bg-slate-900 hover:bg-blue-600"
                              : "bg-amber-600 hover:bg-amber-700"
                          }`}
                        >
                          <Repeat className="h-3.5 w-3.5" />
                          {followUpTab === "secondary"
                            ? "Create Secondary Follow Up"
                            : "Create Follow Up"}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openEmailComposer(client)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition active:scale-[0.99] ${
                          hasSavedEmailDraft
                            ? "bg-blue-600 hover:bg-blue-700"
                            : "bg-slate-900 hover:bg-blue-600"
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        {hasSavedEmailDraft
                          ? "Open Saved Draft"
                          : subTab === "already_sent"
                          ? "Compose Email"
                          : "Create Email"}
                      </button>
                    )}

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
      {subTab !== "follow_ups" && visibleMissingEmails.length > 0 && (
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

      {/* Unified In-App Email & Follow-Up Draft Composer Modal */}
      {composeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
          onClick={() => setComposeTarget(null)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`flex items-center justify-between border-b border-slate-100 px-6 py-4 ${
                composeTarget.mode === "email"
                  ? "bg-blue-50/70"
                  : "bg-amber-50/70"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-white ${
                    composeTarget.mode === "email"
                      ? "bg-slate-900"
                      : "bg-amber-600"
                  }`}
                >
                  {composeTarget.mode === "email" ? (
                    <Mail className="h-4 w-4" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    {composeTarget.mode === "email"
                      ? "Email Draft Composer"
                      : composeTarget.mode === "secondary"
                      ? "Create Secondary Follow-Up Draft"
                      : "Create Primary Follow-Up Draft"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {composeTarget.client.company_name} ·{" "}
                    {composeTarget.client.client_name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setComposeTarget(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-white/80 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreateGmailDraft}
              className="space-y-4 px-6 py-5"
            >
              {/* Quick Sender Account Switcher inside Composer */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-3.5 py-2 ring-1 ring-slate-200/70">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  From Inbox
                </span>
                <div className="inline-flex items-center gap-1">
                  {SENDER_ACCOUNTS.map((acct) => {
                    const isSelected = activeSender === acct.email;
                    return (
                      <button
                        key={acct.email}
                        type="button"
                        onClick={() => handleSelectSender(acct.email)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                          isSelected
                            ? "bg-slate-900 text-white shadow-xs"
                            : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"
                        }`}
                      >
                        {acct.email}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="label-apple">To</label>
                  <EmailInput
                    type="email"
                    required
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    className="input-apple"
                  />
                </div>
                <div>
                  <label className="label-apple">CC</label>
                  <EmailInput
                    type="text"
                    value={composeCc}
                    onChange={(e) => setComposeCc(e.target.value)}
                    placeholder="Optional"
                    className="input-apple"
                  />
                </div>
                <div>
                  <label className="label-apple">BCC</label>
                  <EmailInput
                    type="text"
                    value={composeBcc}
                    onChange={(e) => setComposeBcc(e.target.value)}
                    placeholder="Optional"
                    className="input-apple"
                  />
                </div>
              </div>

              <div>
                <label className="label-apple">Subject</label>
                <input
                  type="text"
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Write your email subject..."
                  className="input-apple"
                />
              </div>

              <div>
                <label className="label-apple">Body</label>
                <textarea
                  rows={7}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  placeholder="Write your email message here — save it in the app now and push to Gmail Drafts whenever you're ready..."
                  className="input-apple resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-400">
                  Saved permanently · Inbox: {activeSender}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingDraft}
                    onClick={handleSaveDraftOnly}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5 text-blue-600" />
                    {isSavingDraft ? "Saving..." : "Save Draft in App"}
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingDraft}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition disabled:opacity-60 ${
                      composeTarget.mode === "email"
                        ? "bg-slate-900 hover:bg-blue-600"
                        : "bg-amber-600 hover:bg-amber-700"
                    }`}
                  >
                    <Mail className="h-3.5 w-3.5" />
                    {isSavingDraft ? "Opening..." : "Create Gmail Draft"}
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </form>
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
