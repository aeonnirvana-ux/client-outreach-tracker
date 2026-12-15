import React, { useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Ban,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  FileUp,
  Linkedin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
} from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientRecord,
  ClientStatus,
} from "../types";
import {
  deleteClient,
  getPdfDownloadUrl,
  updateClient,
  uploadClientPdf,
} from "../api";
import {
  computeKpis,
  formatCurrency,
  formatShortDate,
  getDaysWithoutReply,
  getDemoAppBadgeClasses,
  getPaymentStatusClasses,
  getStatusSelectClasses,
} from "../utils";
import { PdfPreviewModal } from "./PdfPreviewModal";
import { EditClientDrawer } from "./EditClientDrawer";

interface LinkedInPageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onClientDeleted: (id: number) => void;
  onGoToLog: () => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type LiFilter =
  | "All"
  | "Client Logged"
  | "Awaiting Reply"
  | "Needs Follow-Up (3d+)"
  | "Accepted";

type SortKey =
  | "company_name"
  | "demo_app_sent"
  | "date_sent"
  | "days_without_reply"
  | "status"
  | "deal_value_usd";

const LI_FILTERS: LiFilter[] = [
  "All",
  "Client Logged",
  "Awaiting Reply",
  "Needs Follow-Up (3d+)",
  "Accepted",
];

export const LinkedInPage: React.FC<LinkedInPageProps> = ({
  clients,
  batches,
  onClientUpdated,
  onClientDeleted,
  onGoToLog,
  onNotify,
}) => {
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState<string>("all");
  const [activeFilter, setActiveFilter] = useState<LiFilter>("All");
  const [sortKey, setSortKey] = useState<SortKey>("date_sent");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [previewClientId, setPreviewClientId] = useState<number | null>(null);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [uploadingClientId, setUploadingClientId] = useState<number | null>(null);

  const uploadTargetIdRef = useRef<number | null>(null);
  const tableFileInputRef = useRef<HTMLInputElement>(null);

  // LinkedIn-only active (non-archived) clients (zero overlap with Email tabs)
  const linkedInClients = useMemo(
    () => clients.filter((c) => !c.is_archived && c.channel === "linkedin"),
    [clients]
  );

  const activeClients = useMemo(
    () => linkedInClients.filter((c) => c.status !== "Declined"),
    [linkedInClients]
  );

  const declinedClients = useMemo(
    () => linkedInClients.filter((c) => c.status === "Declined"),
    [linkedInClients]
  );

  const kpis = useMemo(() => {
    const base = computeKpis(linkedInClients);
    const clientLoggedCount = linkedInClients.filter(
      (c) => c.status === "Client Logged"
    ).length;
    const sentStatuses = new Set<ClientStatus>([
      "Sent",
      "Followed Up",
      "Replied",
      "Demo Booked",
      "Proposal Sent",
      "Accepted",
    ]);
    const dmsSentCount = linkedInClients.filter((c) =>
      sentStatuses.has(c.status)
    ).length;
    return {
      ...base,
      clientLoggedCount,
      dmsSentCount,
      declinedCount: declinedClients.length,
    };
  }, [linkedInClients, declinedClients]);

  const previewClient = useMemo(
    () => linkedInClients.find((c) => c.id === previewClientId) ?? null,
    [linkedInClients, previewClientId]
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((p) => (p === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "company_name" ? "asc" : "desc");
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = activeClients.filter((client) => {
      if (batchFilter !== "all" && String(client.batch_id) !== batchFilter)
        return false;
      const days = getDaysWithoutReply(client.date_sent, client.status);
      if (activeFilter === "Client Logged" && client.status !== "Client Logged")
        return false;
      if (activeFilter === "Awaiting Reply" && days === null) return false;
      if (activeFilter === "Needs Follow-Up (3d+)" && (days === null || days < 3))
        return false;
      if (activeFilter === "Accepted" && client.status !== "Accepted") return false;
      if (!q) return true;
      return (
        client.company_name.toLowerCase().includes(q) ||
        client.client_name.toLowerCase().includes(q) ||
        (client.linkedin_url || "").toLowerCase().includes(q) ||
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
        case "status":
          return a.status.localeCompare(b.status) * dir;
        case "days_without_reply": {
          const da = getDaysWithoutReply(a.date_sent, a.status) ?? -1;
          const db = getDaysWithoutReply(b.date_sent, b.status) ?? -1;
          return (da - db) * dir;
        }
        case "deal_value_usd":
          return ((a.deal_value_usd ?? -1) - (b.deal_value_usd ?? -1)) * dir;
      }
    });
  }, [activeClients, search, batchFilter, activeFilter, sortKey, sortDir]);

  const handleStatusChange = async (client: ClientRecord, newStatus: ClientStatus) => {
    try {
      const updated = await updateClient(client.id, { status: newStatus });
      onClientUpdated(updated);
      onNotify(`${client.company_name} → ${newStatus}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to update status.", "error");
    }
  };

  const handleDelete = async (client: ClientRecord) => {
    if (!window.confirm(`Delete ${client.company_name} (${client.client_name})?`))
      return;
    try {
      await deleteClient(client.id);
      onClientDeleted(client.id);
      onNotify(`Deleted ${client.company_name}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to delete.", "error");
    }
  };

  const handleUploadPdf = async (client: ClientRecord, file: File) => {
    setUploadingClientId(client.id);
    try {
      const updated = await uploadClientPdf(client.id, file);
      onClientUpdated(updated);
      onNotify(`Attached ${file.name} to ${client.company_name}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to upload PDF.", "error");
    } finally {
      setUploadingClientId(null);
    }
  };

  const filterCounts: Record<LiFilter, number> = {
    All: activeClients.length,
    "Client Logged": kpis.clientLoggedCount,
    "Awaiting Reply": kpis.awaitingReply,
    "Needs Follow-Up (3d+)": kpis.overdueFollowups,
    Accepted: kpis.acceptedDeals,
  };

  return (
    <div className="space-y-6">
      <input
        ref={tableFileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          const tid = uploadTargetIdRef.current;
          if (!file || tid === null) return;
          const target = linkedInClients.find((c) => c.id === tid);
          if (target) await handleUploadPdf(target, file);
        }}
      />

      {/* LinkedIn Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0A66C2] text-white shadow-sm">
            <Linkedin className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              LinkedIn DM Outreach
            </h1>
            <p className="text-xs text-slate-500">
              Dedicated tracker for LinkedIn profile DMs — completely separate from Email Master Table.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onGoToLog}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A66C2] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#004182]"
        >
          <Plus className="h-3.5 w-3.5" />
          Log LinkedIn Client
        </button>
      </div>

      {/* KPI Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Clients Logged</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {kpis.clientLoggedCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {kpis.totalLogged} total incl. declined
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">DMs Sent</span>
            <Send className="h-4 w-4 text-[#0A66C2]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[#0A66C2]">
            {kpis.dmsSentCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {kpis.awaitingReply} awaiting · {kpis.overdueFollowups} overdue
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Declined</span>
            <Ban className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {kpis.declinedCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Accepted Deals</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-emerald-700">
            {kpis.acceptedDeals}
          </p>
        </div>

        <div className="col-span-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card sm:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">LinkedIn Pipeline</span>
            <DollarSign className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {formatCurrency(kpis.totalPipelineValue)}
          </p>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-col gap-3.5 border-b border-slate-100 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-[240px] flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company, name, LinkedIn URL, notes..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3.5 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter LinkedIn clients by source batch"
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="all">All Batches ({activeClients.length})</option>
                {batches.map((b) => {
                  const cnt = activeClients.filter((c) => c.batch_id === b.id).length;
                  return (
                    <option key={b.id} value={String(b.id)}>
                      From {b.name} ({cnt})
                    </option>
                  );
                })}
              </select>

              <div className="flex flex-wrap items-center gap-1.5">
                {LI_FILTERS.map((f) => {
                const isActive = activeFilter === f;
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setActiveFilter(f)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      isActive
                        ? "bg-[#0A66C2] text-white shadow-sm"
                        : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    <span>{f}</span>
                    <span
                      className={`rounded-full px-1.5 text-[10px] ${
                        isActive ? "bg-white/20 text-white" : "bg-white text-slate-500"
                      }`}
                    >
                      {filterCounts[f]}
                    </span>
                  </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] border-collapse text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-5 pr-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("company_name")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Company & Client <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">LinkedIn Profile</th>
                <th className="px-3 py-3">Demo App</th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("date_sent")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Date Logged <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("days_without_reply")}
                    className="inline-flex items-center gap-1 hover:text-slate-800"
                  >
                    Days No Reply <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Plan & Payment</th>
                <th className="px-3 py-3">PDF</th>
                <th className="py-3 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-16 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      {linkedInClients.length === 0
                        ? "No LinkedIn DM clients logged yet"
                        : "No matching LinkedIn clients"}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Go to Log Client and switch to the LinkedIn DM section below the email boxes to add prospects here.
                    </p>
                    {linkedInClients.length === 0 && (
                      <button
                        type="button"
                        onClick={onGoToLog}
                        className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#0A66C2] px-4 py-2 text-xs font-medium text-white hover:bg-[#004182]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Log First LinkedIn Client
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((client) => {
                  const days = getDaysWithoutReply(client.date_sent, client.status);
                  const hasDeal =
                    Boolean(client.plan_scope) || client.deal_value_usd !== null;
                  return (
                    <tr key={client.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 pl-5 pr-3 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {client.company_name}
                          </span>
                          {client.batch_name && (
                            <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0A66C2] ring-1 ring-inset ring-sky-600/15">
                              {client.batch_name}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-600">
                          {client.client_name}
                        </div>
                        {client.notes && (
                          <p
                            className="mt-1 max-w-[240px] truncate text-[11px] text-slate-400"
                            title={client.notes}
                          >
                            {client.notes}
                          </p>
                        )}
                      </td>

                      <td className="px-3 py-3.5 align-top">
                        {client.linkedin_url ? (
                          <a
                            href={client.linkedin_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0A66C2] ring-1 ring-inset ring-sky-600/15 transition hover:bg-sky-100"
                          >
                            <Linkedin className="h-3.5 w-3.5" />
                            Open Profile / DM
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-300">No URL</span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 align-top">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${getDemoAppBadgeClasses(
                            client.demo_app_sent
                          )}`}
                        >
                          {client.demo_app_sent}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top text-xs text-slate-600">
                        {formatShortDate(client.date_sent)}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        {days === null ? (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-400">
                            {client.status === "Client Logged" ? "Logged" : "—"}
                          </span>
                        ) : days >= 7 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20">
                            {days}d overdue
                          </span>
                        ) : days >= 3 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
                            {days}d follow up
                          </span>
                        ) : (
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            {days === 0 ? "Today" : `${days}d`}
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3.5 align-top">
                        <select
                          value={client.status}
                          onChange={(e) =>
                            handleStatusChange(client, e.target.value as ClientStatus)
                          }
                          className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs font-medium ${getStatusSelectClasses(
                            client.status
                          )}`}
                        >
                          {CLIENT_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt} className="bg-white text-slate-900">
                              {opt}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="max-w-[200px] px-3 py-3.5 align-top">
                        {!hasDeal ? (
                          <span className="text-xs text-slate-300">—</span>
                        ) : (
                          <div className="space-y-1">
                            {client.plan_scope && (
                              <div className="truncate text-xs font-medium text-slate-800">
                                {client.plan_scope}
                              </div>
                            )}
                            {client.deal_value_usd !== null && (
                              <div className="text-xs font-semibold text-slate-900">
                                {formatCurrency(client.deal_value_usd)}
                              </div>
                            )}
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

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        {uploadingClientId === client.id ? (
                          <span className="text-xs text-blue-600">Uploading...</span>
                        ) : client.pdf_filename ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewClientId(client.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Preview
                            </button>
                            <a
                              href={getPdfDownloadUrl(client.id)}
                              className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                uploadTargetIdRef.current = client.id;
                                tableFileInputRef.current?.click();
                              }}
                              className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              uploadTargetIdRef.current = client.id;
                              tableFileInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600"
                          >
                            <FileUp className="h-3.5 w-3.5" />
                            PDF
                          </button>
                        )}
                      </td>

                      <td className="whitespace-nowrap py-3.5 pl-3 pr-5 text-right align-top">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingClient(client)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(client)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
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

      {/* Declined LinkedIn Section */}
      {declinedClients.length > 0 && (
        <div className="overflow-hidden rounded-3xl border border-rose-200/80 bg-white shadow-card">
          <div className="border-b border-rose-100 bg-rose-50/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-rose-900">
              Declined LinkedIn Prospects ({declinedClients.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {declinedClients.map((client) => (
              <div
                key={client.id}
                className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">
                    {client.company_name}
                  </span>{" "}
                  · <span className="text-slate-500">{client.client_name}</span>
                </div>
                <select
                  value={client.status}
                  onChange={(e) =>
                    handleStatusChange(client, e.target.value as ClientStatus)
                  }
                  className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${getStatusSelectClasses(
                    client.status
                  )}`}
                >
                  {CLIENT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt} className="bg-white text-slate-900">
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      <PdfPreviewModal
        client={previewClient}
        onClose={() => setPreviewClientId(null)}
        onReplacePdf={handleUploadPdf}
      />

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
