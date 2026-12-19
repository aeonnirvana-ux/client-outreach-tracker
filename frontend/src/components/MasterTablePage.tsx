import { EmailAddress } from "./EmailAddress";
import React, { useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowUpDown,
  Ban,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderPlus,
  Layers,
  Linkedin,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientRecord,
  ClientStatus,
} from "../types";
import {
  bulkDeleteClients,
  bulkMoveClients,
  deleteClient,
  getExportCsvUrl,
  getExportSheetsUrl,
  getPdfDownloadUrl,
  updateClient,
  uploadClientPdf,
} from "../api";
import {
  computeKpis,
  formatCurrency,
  formatShortDate,
  formatTime12h,
  getDaysWithoutReply,
  getDemoAppBadgeClasses,
  getFollowupBadgeMeta,
  getPaymentStatusClasses,
  getStatusSelectClasses,
  getTodayIso,
  getTomorrowIso,
  isScheduledTimeDue,
} from "../utils";
import { PdfPreviewModal } from "./PdfPreviewModal";
import { EditClientDrawer } from "./EditClientDrawer";
import { BulkActionBar } from "./BulkActionBar";
import { TimePicker12h } from "./TimePicker12h";

interface MasterTablePageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  isLoading: boolean;
  onClientUpdated: (updated: ClientRecord) => void;
  onClientsUpdatedMany: (updated: ClientRecord[]) => void;
  onClientDeleted: (id: number) => void;
  onClientsDeletedMany: (ids: number[]) => void;
  onOpenCreateBatch: () => void;
  onGoToLog: () => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type QuickFilter =
  | "All"
  | "Scheduled"
  | "Followed Up"
  | "Awaiting Reply"
  | "Needs Follow-Up (3d+)"
  | "Accepted"
  | "Northstar-HR"
  | "Kestrel HR";

type SortKey =
  | "company_name"
  | "demo_app_sent"
  | "date_sent"
  | "scheduled_email_date"
  | "days_without_reply"
  | "status"
  | "deal_value_usd";

const QUICK_FILTERS: QuickFilter[] = [
  "All",
  "Scheduled",
  "Followed Up",
  "Awaiting Reply",
  "Needs Follow-Up (3d+)",
  "Accepted",
  "Northstar-HR",
  "Kestrel HR",
];

export const MasterTablePage: React.FC<MasterTablePageProps> = ({
  clients,
  batches,
  isLoading,
  onClientUpdated,
  onClientsUpdatedMany,
  onClientDeleted,
  onClientsDeletedMany,
  onOpenCreateBatch,
  onGoToLog,
  onNotify,
}) => {
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<QuickFilter>("All");
  const [sortKey, setSortKey] = useState<SortKey>("date_sent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [previewClientId, setPreviewClientId] = useState<number | null>(null);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [uploadingClientId, setUploadingClientId] = useState<number | null>(null);
  const [schedulingClientId, setSchedulingClientId] = useState<number | null>(null);
  const [schedDateDraft, setSchedDateDraft] = useState<string>("");
  const [schedTimeDraft, setSchedTimeDraft] = useState<string>("09:00");
  const [schedulingFuId, setSchedulingFuId] = useState<number | null>(null);
  const [fuDateDraft, setFuDateDraft] = useState<string>("");
  const [fuTimeDraft, setFuTimeDraft] = useState<string>("09:00");
  const [showSheetsModal, setShowSheetsModal] = useState(false);
  const [showTabMenu, setShowTabMenu] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<number | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const uploadTargetIdRef = useRef<number | null>(null);
  const tableFileInputRef = useRef<HTMLInputElement>(null);

  const emailClients = useMemo(
    () =>
      clients.filter(
        (c) => !c.is_archived && (c.channel || "email") === "email"
      ),
    [clients]
  );

  const activeEmailClients = useMemo(
    () => emailClients.filter((c) => c.status !== "Declined"),
    [emailClients]
  );

  const declinedEmailClients = useMemo(
    () => emailClients.filter((c) => c.status === "Declined"),
    [emailClients]
  );

  const kpis = useMemo(() => {
    const base = computeKpis(emailClients);
    const clientLoggedCount = emailClients.filter(
      (c) => c.status === "Client Logged"
    ).length;
    const draftedCount = emailClients.filter((c) => c.status === "Drafted").length;
    const scheduledCount = emailClients.filter(
      (c) => c.status === "Scheduled"
    ).length;
    const sentStatuses = new Set<ClientStatus>([
      "Sent",
      "Followed Up",
      "Replied",
      "Demo Booked",
      "Proposal Sent",
      "Accepted",
    ]);
    const emailsSentCount = emailClients.filter((c) =>
      sentStatuses.has(c.status)
    ).length;
    const followedUpCount = emailClients.filter(
      (c) => c.status === "Followed Up"
    ).length;
    const scheduledFollowupsCount = emailClients.filter(
      (c) => c.followup_status === "Scheduled"
    ).length;
    const declinedCount = declinedEmailClients.length;

    return {
      ...base,
      clientLoggedCount,
      draftedCount,
      scheduledCount,
      emailsSentCount,
      followedUpCount,
      scheduledFollowupsCount,
      declinedCount,
    };
  }, [emailClients, declinedEmailClients]);

  const previewClient = useMemo(
    () => emailClients.find((c) => c.id === previewClientId) ?? null,
    [emailClients, previewClientId]
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "company_name" || key === "demo_app_sent" ? "asc" : "desc");
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();

    const filtered = activeEmailClients.filter((client) => {
      const days = getDaysWithoutReply(client.date_sent, client.status);

      if (activeFilter === "Scheduled" && client.status !== "Scheduled") return false;
      if (activeFilter === "Followed Up" && client.status !== "Followed Up") return false;
      if (activeFilter === "Awaiting Reply" && days === null) return false;
      if (activeFilter === "Needs Follow-Up (3d+)" && (days === null || days < 3))
        return false;
      if (activeFilter === "Accepted" && client.status !== "Accepted") return false;
      if (activeFilter === "Northstar-HR" && client.demo_app_sent !== "Northstar-HR")
        return false;
      if (activeFilter === "Kestrel HR" && client.demo_app_sent !== "Kestrel HR")
        return false;

      if (!q) return true;
      return (
        client.company_name.toLowerCase().includes(q) ||
        client.client_name.toLowerCase().includes(q) ||
        client.client_email.toLowerCase().includes(q) ||
        client.demo_app_sent.toLowerCase().includes(q) ||
        client.plan_scope.toLowerCase().includes(q) ||
        client.notes.toLowerCase().includes(q)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case "company_name":
          return a.company_name.localeCompare(b.company_name) * dir;
        case "demo_app_sent":
          return a.demo_app_sent.localeCompare(b.demo_app_sent) * dir;
        case "date_sent":
          return a.date_sent.localeCompare(b.date_sent) * dir;
        case "scheduled_email_date": {
          const sa = a.scheduled_email_date || "";
          const sb = b.scheduled_email_date || "";
          if (!sa && !sb) return 0;
          if (!sa) return 1;
          if (!sb) return -1;
          return sa.localeCompare(sb) * dir;
        }
        case "status":
          return a.status.localeCompare(b.status) * dir;
        case "days_without_reply": {
          const da = getDaysWithoutReply(a.date_sent, a.status) ?? -1;
          const db = getDaysWithoutReply(b.date_sent, b.status) ?? -1;
          return (da - db) * dir;
        }
        case "deal_value_usd": {
          const va = a.deal_value_usd ?? -1;
          const vb = b.deal_value_usd ?? -1;
          return (va - vb) * dir;
        }
      }
    });
  }, [activeEmailClients, search, activeFilter, sortKey, sortDir]);

  const handleInlineStatusChange = async (
    client: ClientRecord,
    newStatus: ClientStatus
  ) => {
    try {
      const updated = await updateClient(client.id, { status: newStatus });
      onClientUpdated(updated);
      onNotify(`${client.company_name} → ${newStatus}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to update status.",
        "error"
      );
    }
  };

  const startInlineSchedule = (client: ClientRecord) => {
    setSchedulingClientId(client.id);
    setSchedDateDraft(client.scheduled_email_date || getTomorrowIso());
    setSchedTimeDraft(client.scheduled_email_time || "09:00");
  };

  const handleInlineScheduleChange = async (
    client: ClientRecord,
    newDate: string | null,
    newTime: string | null = null
  ) => {
    try {
      const payload: {
        scheduled_email_date: string | null;
        scheduled_email_time: string | null;
        status?: ClientStatus;
        date_sent?: string;
      } = {
        scheduled_email_date: newDate,
        scheduled_email_time: newDate ? newTime || "09:00" : null,
      };

      if (newDate) {
        if (isScheduledTimeDue(newDate, newTime || "09:00")) {
          if (
            client.status === "Client Logged" ||
            client.status === "Drafted" ||
            client.status === "Scheduled"
          ) {
            payload.status = "Sent";
            payload.date_sent = newDate;
          }
        } else if (
          client.status === "Client Logged" ||
          client.status === "Drafted" ||
          client.status === "Sent"
        ) {
          payload.status = "Scheduled";
        }
      } else if (client.status === "Scheduled") {
        payload.status = "Client Logged";
      }

      const updated = await updateClient(client.id, payload);
      onClientUpdated(updated);
      setSchedulingClientId(null);
      onNotify(
        newDate
          ? `${client.company_name} scheduled for ${formatShortDate(newDate)}${
              newTime ? ` at ${formatTime12h(newTime)}` : ""
            }`
          : `Cleared scheduled date for ${client.company_name}`,
        "success"
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to update scheduled date.",
        "error"
      );
    }
  };

  const handleSaveFollowUpSchedule = async (
    client: ClientRecord,
    dateVal: string | null,
    timeVal: string | null
  ) => {
    try {
      const stage = client.followup_stage === "secondary" ? "secondary" : "primary";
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

  const handleArchiveClient = async (client: ClientRecord) => {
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
    const confirmed = window.confirm(
      `Delete ${client.company_name} (${client.client_name})? This also removes any attached PDF.`
    );
    if (!confirmed) return;

    try {
      await deleteClient(client.id);
      onClientDeleted(client.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(client.id);
        return next;
      });
      onNotify(`Deleted ${client.company_name}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete client.",
        "error"
      );
    }
  };

  const toggleRowSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectionMode(true);
    setSelectedIds(new Set(filteredAndSorted.map((c) => c.id)));
    setShowTabMenu(false);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleBulkMove = async (targetBatchId: number) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      const updated = await bulkMoveClients(ids, targetBatchId);
      onClientsUpdatedMany(updated);
      const targetName =
        batches.find((b) => b.id === targetBatchId)?.name || "selected batch";
      onNotify(`Moved ${ids.length} client${ids.length > 1 ? "s" : ""} to ${targetName}`, "success");
      handleClearSelection();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to move clients.",
        "error"
      );
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const confirmed = window.confirm(
      `Delete ${ids.length} selected client${ids.length > 1 ? "s" : ""}? This also removes any attached PDFs.`
    );
    if (!confirmed) return;
    try {
      await bulkDeleteClients(ids);
      onClientsDeletedMany(ids);
      onNotify(`Deleted ${ids.length} client${ids.length > 1 ? "s" : ""}`, "success");
      handleClearSelection();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete clients.",
        "error"
      );
    }
  };

  const handleUploadPdf = async (client: ClientRecord, file: File) => {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      onNotify("Only PDF files are supported.", "error");
      return;
    }
    setUploadingClientId(client.id);
    try {
      const updated = await uploadClientPdf(client.id, file);
      onClientUpdated(updated);
      onNotify(`Attached ${file.name} to ${client.company_name}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload PDF.",
        "error"
      );
    } finally {
      setUploadingClientId(null);
    }
  };

  const triggerTableUpload = (clientId: number) => {
    uploadTargetIdRef.current = clientId;
    tableFileInputRef.current?.click();
  };

  const filterCounts = useMemo(() => {
    const counts: Record<QuickFilter, number> = {
      All: activeEmailClients.length,
      Scheduled: activeEmailClients.filter((c) => c.status === "Scheduled").length,
      "Followed Up": activeEmailClients.filter((c) => c.status === "Followed Up").length,
      "Awaiting Reply": kpis.awaitingReply,
      "Needs Follow-Up (3d+)": kpis.overdueFollowups,
      Accepted: kpis.acceptedDeals,
      "Northstar-HR": activeEmailClients.filter(
        (c) => c.demo_app_sent === "Northstar-HR"
      ).length,
      "Kestrel HR": activeEmailClients.filter(
        (c) => c.demo_app_sent === "Kestrel HR"
      ).length,
    };
    return counts;
  }, [activeEmailClients, kpis]);

  return (
    <div className="space-y-6">
      {/* Hidden file input for 1-click upload/replace from table */}
      <input
        ref={tableFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          const targetId = uploadTargetIdRef.current;
          if (!file || targetId === null) return;
          const targetClient = clients.find((c) => c.id === targetId);
          if (targetClient) {
            await handleUploadPdf(targetClient, file);
          }
        }}
      />

      {/* Dynamic KPI Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Clients Logged</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {kpis.clientLoggedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {kpis.totalLogged} total incl. declined
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Emails Drafted</span>
            <FileText className="h-4 w-4 text-slate-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {kpis.draftedCount}
          </p>
          {kpis.scheduledCount > 0 && (
            <p className="mt-0.5 text-[11px] font-medium text-violet-600">
              {kpis.scheduledCount} scheduled
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Emails Sent</span>
            <Send className="h-4 w-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-blue-700">
            {kpis.emailsSentCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {kpis.awaitingReply} awaiting ·{" "}
            <span className={kpis.overdueFollowups > 0 ? "font-semibold text-amber-600" : ""}>
              {kpis.overdueFollowups} overdue
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Followed Up</span>
            <Repeat className="h-4 w-4 text-amber-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold tracking-tight ${
              kpis.followedUpCount > 0 ? "text-amber-600" : "text-slate-900"
            }`}
          >
            {kpis.followedUpCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {kpis.scheduledFollowupsCount > 0 ? (
              <span className="font-medium text-violet-600">
                {kpis.scheduledFollowupsCount} follow-up scheduled
              </span>
            ) : (
              "Active follow-ups sent"
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Emails Declined</span>
            <Ban className="h-4 w-4 text-rose-500" />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold tracking-tight ${
              kpis.declinedCount > 0 ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {kpis.declinedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Moved to Declined Mails
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Accepted Deals</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-emerald-700">
            {kpis.acceptedDeals}
          </p>
          {kpis.acceptedValue > 0 && (
            <p className="mt-0.5 text-[11px] font-medium text-emerald-600">
              {formatCurrency(kpis.acceptedValue)} won
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pipeline Value</span>
            <DollarSign className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {formatCurrency(kpis.totalPipelineValue)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Active email deals
          </p>
        </div>
      </div>

      {/* Toolbar: Search + Filter Pills + Export CSV */}
      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-col gap-3.5 border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, client, email, plan, notes..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenCreateBatch}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                New Batch
              </button>
              <button
                type="button"
                onClick={() => {
                  const link = document.createElement("a");
                  link.href = getExportSheetsUrl();
                  link.download = "";
                  document.body.appendChild(link);
                  link.click();
                  link.remove();
                  setShowSheetsModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                Open in Google Sheets
              </button>
              <a
                href={getExportCsvUrl()}
                title="Download raw CSV"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </a>
              <button
                type="button"
                onClick={onGoToLog}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Log Client
              </button>

              {/* Whole-tab 3 vertical dots menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowTabMenu((prev) => !prev)}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
                  title="Table options"
                  aria-label="Table options"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>
                {showTabMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setShowTabMenu(false)}
                    />
                    <div className="absolute right-0 top-10 z-30 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                      <button
                        type="button"
                        onClick={handleSelectAllVisible}
                        disabled={filteredAndSorted.length === 0}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                        Select All Clients ({filteredAndSorted.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectionMode) {
                            handleClearSelection();
                          } else {
                            setSelectionMode(true);
                          }
                          setShowTabMenu(false);
                        }}
                        className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Layers className="h-3.5 w-3.5 text-slate-500" />
                        {selectionMode ? "Exit Selection Mode" : "Select Multiple"}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_FILTERS.map((filter) => {
              const isActive = activeFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setActiveFilter(filter)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  }`}
                >
                  <span>{filter}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                      isActive
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-500"
                    }`}
                  >
                    {filterCounts[filter]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Full-width Crisp Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {selectionMode && (
                  <th className="w-10 py-3 pl-5 pr-1">
                    <input
                      type="checkbox"
                      aria-label="Select all visible clients"
                      checked={
                        filteredAndSorted.length > 0 &&
                        filteredAndSorted.every((c) => selectedIds.has(c.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(
                            new Set(filteredAndSorted.map((c) => c.id))
                          );
                        } else {
                          setSelectedIds(new Set());
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                  </th>
                )}
                <th className={`py-3 ${selectionMode ? "pl-2" : "pl-5"} pr-3`}>
                  <button
                    type="button"
                    onClick={() => toggleSort("company_name")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Company & Client
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("demo_app_sent")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Demo App
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("date_sent")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Date Logged
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("scheduled_email_date")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Email Scheduled
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("days_without_reply")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Days No Reply
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Status
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("deal_value_usd")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Plan & Payment
                    <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">PDF Attachment</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {isLoading ? (
                <tr>
                  <td colSpan={selectionMode ? 10 : 9} className="py-16 text-center text-sm text-slate-400">
                    Loading your clients...
                  </td>
                </tr>
              ) : filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={selectionMode ? 10 : 9} className="py-16 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {clients.length === 0
                        ? "No clients logged yet"
                        : "No matching clients found"}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {clients.length === 0
                        ? "Log your first outreach prospect to start tracking follow-ups and deals."
                        : "Try clearing your search or switching the active filter pill."}
                    </p>
                    {clients.length === 0 && (
                      <button
                        type="button"
                        onClick={onGoToLog}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Log First Client
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((client) => {
                  const days = getDaysWithoutReply(client.date_sent, client.status);
                  const hasDealInfo =
                    Boolean(client.plan_scope) ||
                    client.deal_value_usd !== null ||
                    Boolean(client.payment_split) ||
                    client.monthly_retainer_usd !== null;

                  return (
                    <tr
                      key={client.id}
                      className={`group transition-colors ${
                        selectedIds.has(client.id)
                          ? "bg-blue-50/60"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      {selectionMode && (
                        <td className="py-3.5 pl-5 pr-1 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Select ${client.company_name}`}
                            checked={selectedIds.has(client.id)}
                            onChange={() => toggleRowSelected(client.id)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                      )}
                      {/* Company & Client */}
                      <td className={`py-3.5 ${selectionMode ? "pl-2" : "pl-5"} pr-3 align-top`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {client.company_name}
                          </span>
                          {client.batch_name && (
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              {client.batch_name}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600">
                          {client.client_name}
                        </div>
                        {client.client_email && (
                          <a
                            href={`mailto:${client.client_email}`}
                            className="mt-0.5 block text-xs text-slate-400 hover:text-blue-600"
                          >
                            <EmailAddress email={client.client_email} />
                          </a>
                        )}
                        {(client.cc_email || client.bcc_email) && (
                          <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-slate-400">
                            {client.cc_email && (
                              <span title={`CC: ${client.cc_email}`}>
                                CC: <EmailAddress email={client.cc_email} />
                              </span>
                            )}
                            {client.bcc_email && (
                              <span title={`BCC: ${client.bcc_email}`}>
                                BCC: <EmailAddress email={client.bcc_email} />
                              </span>
                            )}
                          </div>
                        )}
                        {client.notes && (
                          <p
                            className="mt-1 max-w-[260px] truncate text-[11px] text-slate-400"
                            title={client.notes}
                          >
                            {client.notes}
                          </p>
                        )}
                      </td>

                      {/* Demo App Sent */}
                      <td className="px-3 py-3.5 align-top">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${getDemoAppBadgeClasses(
                            client.demo_app_sent
                          )}`}
                        >
                          {client.demo_app_sent}
                        </span>
                      </td>

                      {/* Date Logged */}
                      <td className="whitespace-nowrap px-3 py-3.5 align-top text-xs text-slate-600">
                        {formatShortDate(client.date_sent)}
                      </td>

                      {/* Email Scheduled Date & Time */}
                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        {schedulingClientId === client.id ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <input
                              type="date"
                              autoFocus
                              value={schedDateDraft}
                              onChange={(e) => setSchedDateDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setSchedulingClientId(null);
                              }}
                              className="rounded-lg border border-blue-400 bg-white px-2 py-1 text-xs text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                            />
                            <TimePicker12h
                              compact
                              ariaLabel="Scheduled email time"
                              value={schedTimeDraft}
                              onChange={setSchedTimeDraft}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (schedDateDraft) {
                                  handleInlineScheduleChange(
                                    client,
                                    schedDateDraft,
                                    schedTimeDraft
                                  );
                                }
                              }}
                              className="rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setSchedulingClientId(null)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : ["Sent", "Followed Up", "Replied", "Demo Booked", "Proposal Sent", "Accepted"].includes(
                            client.status
                          ) ? (
                          (() => {
                            const fuBadge = getFollowupBadgeMeta(client);
                            return (
                              <div className="flex flex-col items-start gap-1">
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                                  <Send className="h-3 w-3" />
                                  Sent
                                </span>
                                <span className="pl-1 text-[10px] text-slate-400">
                                  {formatShortDate(
                                    client.scheduled_email_date || client.date_sent
                                  )}
                                  {client.scheduled_email_time
                                    ? ` · ${formatTime12h(client.scheduled_email_time)}`
                                    : ""}
                                </span>

                                {fuBadge && (
                                  schedulingFuId === client.id ? (
                                    <div className="mt-1 flex flex-wrap items-center gap-1">
                                      <input
                                        type="date"
                                        value={fuDateDraft}
                                        onChange={(e) => setFuDateDraft(e.target.value)}
                                        className="rounded-lg border border-violet-400 bg-white px-2 py-0.5 text-[11px] text-slate-900"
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
                                        className="rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-white"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSchedulingFuId(null)}
                                        className="rounded-lg p-0.5 text-slate-400 hover:bg-slate-100"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="mt-0.5 flex flex-col items-start gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSchedulingFuId(client.id);
                                          setFuDateDraft(
                                            client.followup_scheduled_date ||
                                              getTomorrowIso()
                                          );
                                          setFuTimeDraft(
                                            client.followup_scheduled_time || "09:00"
                                          );
                                        }}
                                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold transition hover:opacity-80 ${fuBadge.classes}`}
                                        title="Click to schedule or reschedule follow-up date & time"
                                      >
                                        <Repeat className="h-2.5 w-2.5" />
                                        {fuBadge.label}
                                      </button>
                                      {fuBadge.sublabel && (
                                        <span className="pl-1 text-[10px] text-slate-400">
                                          {fuBadge.sublabel}
                                        </span>
                                      )}
                                    </div>
                                  )
                                )}
                              </div>
                            );
                          })()
                        ) : client.scheduled_email_date ? (
                          (() => {
                            const todayIso = getTodayIso();
                            const isToday = client.scheduled_email_date === todayIso;
                            const isPast = client.scheduled_email_date < todayIso;
                            const badgeStyle = isToday
                              ? "bg-blue-50 text-blue-700 ring-blue-600/20"
                              : isPast
                              ? "bg-amber-50 text-amber-800 ring-amber-600/20"
                              : "bg-violet-50 text-violet-700 ring-violet-600/20";
                            const timeLabel = formatTime12h(client.scheduled_email_time);
                            return (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startInlineSchedule(client)}
                                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset transition hover:opacity-80 ${badgeStyle}`}
                                  title="Click to change scheduled date & time"
                                >
                                  <CalendarClock className="h-3 w-3" />
                                  {isToday
                                    ? `Today · ${formatShortDate(client.scheduled_email_date)}`
                                    : formatShortDate(client.scheduled_email_date)}
                                  {timeLabel ? ` · ${timeLabel}` : ""}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleInlineScheduleChange(client, null, null)}
                                  className="rounded-full p-0.5 text-slate-300 transition hover:bg-slate-100 hover:text-slate-600"
                                  title="Clear scheduled date"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            );
                          })()
                        ) : (
                          <button
                            type="button"
                            onClick={() => startInlineSchedule(client)}
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-200 px-2 py-1 text-xs font-medium text-slate-400 transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-600"
                          >
                            <CalendarClock className="h-3 w-3" />
                            Schedule
                          </button>
                        )}
                      </td>

                      {/* Days Without Reply */}
                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        {days === null ? (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-400">
                            {client.status === "Client Logged"
                              ? "Logged"
                              : client.status === "Drafted"
                              ? "Draft"
                              : "—"}
                          </span>
                        ) : days >= 7 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                            {days}d overdue
                          </span>
                        ) : days >= 3 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            {days}d follow up
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            {days === 0 ? "Today" : `${days}d`}
                          </span>
                        )}
                      </td>

                      {/* Inline Quick-Change Status */}
                      <td className="px-3 py-3.5 align-top">
                        <select
                          aria-label={`Status for ${client.company_name}`}
                          value={client.status}
                          onChange={(e) =>
                            handleInlineStatusChange(
                              client,
                              e.target.value as ClientStatus
                            )
                          }
                          className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${getStatusSelectClasses(
                            client.status
                          )}`}
                        >
                          {CLIENT_STATUS_OPTIONS.map((opt) => (
                            <option
                              key={opt}
                              value={opt}
                              className="bg-white text-slate-900"
                            >
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Plan & Payment Summary */}
                      <td className="max-w-[230px] px-3 py-3.5 align-top">
                        {!hasDealInfo ? (
                          <span className="text-xs text-slate-300">—</span>
                        ) : (
                          <div className="space-y-1">
                            {client.plan_scope && (
                              <div
                                className="truncate text-xs font-medium text-slate-800"
                                title={client.plan_scope}
                              >
                                {client.plan_scope}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              {client.deal_value_usd !== null && (
                                <span className="font-semibold text-slate-900">
                                  {formatCurrency(client.deal_value_usd)}
                                </span>
                              )}
                              {client.payment_split && (
                                <span className="text-slate-500">
                                  ({client.payment_split})
                                </span>
                              )}
                              {client.monthly_retainer_usd !== null && (
                                <span className="text-slate-500">
                                  + {formatCurrency(client.monthly_retainer_usd)}/mo
                                </span>
                              )}
                            </div>
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${getPaymentStatusClasses(
                                client.payment_status
                              )}`}
                            >
                              {client.payment_status}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* PDF Attachment Column */}
                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        {uploadingClientId === client.id ? (
                          <span className="text-xs text-blue-600">Uploading...</span>
                        ) : client.pdf_filename ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setPreviewClientId(client.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100"
                                title="Preview PDF"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Preview
                              </button>
                              <a
                                href={getPdfDownloadUrl(client.id)}
                                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                                title="Download PDF"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => triggerTableUpload(client.id)}
                                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                                title="Replace PDF"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <p
                              className="max-w-[165px] truncate text-[11px] text-slate-400"
                              title={client.pdf_original_name || client.pdf_filename}
                            >
                              {client.pdf_original_name || client.pdf_filename}
                            </p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => triggerTableUpload(client.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-blue-400 hover:bg-blue-50/60 hover:text-blue-700"
                          >
                            <FileUp className="h-3.5 w-3.5" />
                            Upload PDF
                          </button>
                        )}
                      </td>

                      {/* Per-Client Three Vertical Dots (⋮) Actions Menu */}
                      <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-right align-top">
                        <div className="relative inline-block text-left">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenRowMenuId((prev) =>
                                prev === client.id ? null : client.id
                              )
                            }
                            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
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
                              <div className="absolute right-0 top-9 z-30 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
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
                                  onClick={() => handleArchiveClient(client)}
                                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-amber-700 transition hover:bg-amber-50"
                                >
                                  <Archive className="h-3.5 w-3.5" />
                                  Archive
                                </button>
                                <div className="my-1 border-t border-slate-100" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenRowMenuId(null);
                                    handleDelete(client);
                                  }}
                                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Declined Mails Separate Section */}
      {declinedEmailClients.length > 0 && (
        <div className="overflow-hidden rounded-3xl border border-rose-200/80 bg-white shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-100 bg-rose-50/50 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <Ban className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-rose-900">
                  Declined Mails ({declinedEmailClients.length})
                </h2>
                <p className="text-xs text-rose-700/75">
                  Hidden from the active Master Table and Batches, still counted in total logged clients.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {declinedEmailClients.map((client) => (
              <div
                key={client.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/80"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">
                      {client.company_name}
                    </span>
                    <span className="text-xs text-slate-500">
                      · {client.client_name}
                    </span>
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${getDemoAppBadgeClasses(
                        client.demo_app_sent
                      )}`}
                    >
                      {client.demo_app_sent}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-slate-400">
                    {client.client_email && <span><EmailAddress email={client.client_email} /></span>}
                    <span>Logged {formatShortDate(client.date_sent)}</span>
                    {client.notes && (
                      <span className="max-w-xs truncate">{client.notes}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Status for ${client.company_name}`}
                    value={client.status}
                    onChange={(e) =>
                      handleInlineStatusChange(
                        client,
                        e.target.value as ClientStatus
                      )
                    }
                    className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${getStatusSelectClasses(
                      client.status
                    )}`}
                  >
                    {CLIENT_STATUS_OPTIONS.map((opt) => (
                      <option
                        key={opt}
                        value={opt}
                        className="bg-white text-slate-900"
                      >
                        {opt}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setEditingClient(client)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                    title="Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(client)}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 1-Click PDF Preview Modal */}
      <PdfPreviewModal
        client={previewClient}
        onClose={() => setPreviewClientId(null)}
        onReplacePdf={handleUploadPdf}
      />

      {/* Quick Edit Drawer */}
      <EditClientDrawer
        client={editingClient}
        batches={batches}
        onClose={() => setEditingClient(null)}
        onSaved={onClientUpdated}
        onNotify={onNotify}
      />

      {/* Floating Bottom Bulk Action Bar */}
      <BulkActionBar
        selectedCount={selectedIds.size}
        totalCount={filteredAndSorted.length}
        batches={batches}
        onSelectAll={handleSelectAllVisible}
        onClearSelection={handleClearSelection}
        onMoveToBatch={handleBulkMove}
        onDeleteSelected={handleBulkDelete}
      />

      {/* Google Sheets Guided Export Modal */}
      {showSheetsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setShowSheetsModal(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 bg-emerald-50/70 px-6 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
                  <FileSpreadsheet className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ready for Google Sheets
                  </h3>
                  <p className="text-xs text-emerald-700">
                    Styled dashboard file downloaded
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSheetsModal(false)}
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/70 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5 text-sm text-slate-600">
              <p className="text-xs leading-relaxed text-slate-500">
                Your formatted tracker (with forest-green headers, live KPI cards, color-coded status pills, and summary totals) has been downloaded.
              </p>

              <ol className="space-y-2.5 text-xs text-slate-700">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800">
                    1
                  </span>
                  <span>
                    Click <strong>Open Google Sheets</strong> below to launch a new sheet in Chrome.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-bold text-emerald-800">
                    2
                  </span>
                  <span>
                    In Google Sheets, click <strong>File → Import → Upload</strong> and drag in the downloaded{" "}
                    <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px]">
                      Client_Outreach_Tracker.xlsx
                    </code>{" "}
                    file.
                  </span>
                </li>
              </ol>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSheetsModal(false)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  Close
                </button>
                <a
                  href="https://sheets.new"
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setShowSheetsModal(false)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800"
                >
                  Open Google Sheets
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
