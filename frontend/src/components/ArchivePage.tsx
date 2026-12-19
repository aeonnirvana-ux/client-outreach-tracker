import { EmailAddress } from "./EmailAddress";
import React, { useMemo, useState } from "react";
import {
  Archive,
  Linkedin,
  Mail,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { BatchRecord, ClientRecord } from "../types";
import { deleteClient, updateClient } from "../api";
import {
  formatShortDate,
  getDemoAppBadgeClasses,
  getStatusSelectClasses,
} from "../utils";
import { EditClientDrawer } from "./EditClientDrawer";

interface ArchivePageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onClientDeleted: (id: number) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

export const ArchivePage: React.FC<ArchivePageProps> = ({
  clients,
  batches,
  onClientUpdated,
  onClientDeleted,
  onNotify,
}) => {
  const [search, setSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState<"all" | "email" | "linkedin">(
    "all"
  );
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);

  const archivedClients = useMemo(
    () => clients.filter((c) => Boolean(c.is_archived)),
    [clients]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archivedClients.filter((c) => {
      const ch = c.channel || "email";
      if (channelFilter !== "all" && ch !== channelFilter) return false;
      if (!q) return true;
      return (
        c.company_name.toLowerCase().includes(q) ||
        c.client_name.toLowerCase().includes(q) ||
        c.client_email.toLowerCase().includes(q) ||
        (c.linkedin_url || "").toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [archivedClients, search, channelFilter]);

  const handleRestore = async (client: ClientRecord) => {
    try {
      const updated = await updateClient(client.id, { is_archived: false });
      onClientUpdated(updated);
      onNotify(
        `Restored ${client.company_name} to ${
          updated.channel === "linkedin" ? "LinkedIn" : "Master Table"
        }`,
        "success"
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to restore client.",
        "error"
      );
    }
  };

  const handleDelete = async (client: ClientRecord) => {
    if (
      !window.confirm(
        `Permanently delete ${client.company_name} (${client.client_name})? This cannot be undone.`
      )
    )
      return;
    try {
      await deleteClient(client.id);
      onClientDeleted(client.id);
      onNotify(`Permanently deleted ${client.company_name}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete client.",
        "error"
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
            <Archive className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Archive
            </h1>
            <p className="text-xs text-slate-500">
              Archived clients are safely stored here and hidden from active tabs. Restore any client in 1 click.
            </p>
          </div>
        </div>
        <span className="rounded-full bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-600/20">
          {archivedClients.length} archived
        </span>
      </div>

      {/* Main Archive Card */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="relative min-w-[230px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search archived companies, clients, notes..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3.5 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            />
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
            {(["all", "email", "linkedin"] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`rounded-lg px-3 py-1 font-medium capitalize transition ${
                  channelFilter === ch
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Archive className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">
              {archivedClients.length === 0
                ? "No archived clients yet"
                : "No archived clients match your filter"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Use the ⋮ menu next to any client in Master Table, Create Email, or Batches to archive them here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((client) => (
              <div
                key={client.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/80"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">
                      {client.company_name}
                    </span>
                    <span className="text-xs text-slate-500">
                      · {client.client_name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        client.channel === "linkedin"
                          ? "bg-sky-50 text-[#0A66C2]"
                          : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {client.channel === "linkedin" ? (
                        <Linkedin className="h-3 w-3" />
                      ) : (
                        <Mail className="h-3 w-3" />
                      )}
                      {client.channel === "linkedin" ? "LinkedIn" : "Email"}
                    </span>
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

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-400">
                    {client.client_email && <span><EmailAddress email={client.client_email} /></span>}
                    {client.linkedin_url && (
                      <a
                        href={client.linkedin_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#0A66C2] hover:underline"
                      >
                        LinkedIn Profile
                      </a>
                    )}
                    <span>Logged {formatShortDate(client.date_sent)}</span>
                    {client.archived_at && (
                      <span>Archived {client.archived_at.slice(0, 10)}</span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRestore(client)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingClient(client)}
                    className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                    title="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(client)}
                    className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete permanently"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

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
