import { EmailAddress } from "./EmailAddress";
import React, { useEffect, useMemo, useState } from "react";
import {
  Archive,
  CalendarClock,
  CheckSquare,
  FolderInput,
  FolderPlus,
  Layers,
  MoreVertical,
  Pencil,
  Plus,
  Repeat,
  Table2,
  Trash2,
  Users,
} from "lucide-react";
import { BatchRecord, ClientRecord } from "../types";
import {
  bulkDeleteClients,
  bulkMoveClients,
  deleteBatch,
  deleteClient,
  renameBatch,
  updateClient,
} from "../api";
import {
  formatCurrency,
  formatShortDate,
  formatTime12h,
  getDaysWithoutReply,
  getDemoAppBadgeClasses,
  getFollowupBadgeMeta,
  getStatusSelectClasses,
} from "../utils";
import { EditClientDrawer } from "./EditClientDrawer";
import { BulkActionBar } from "./BulkActionBar";
import { BulkEditModal } from "./BulkEditModal";

interface BatchesPageProps {
  batches: BatchRecord[];
  clients: ClientRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onClientsUpdatedMany: (updated: ClientRecord[]) => void;
  onClientDeleted: (id: number) => void;
  onClientsDeletedMany: (ids: number[]) => void;
  onBatchesChanged: () => Promise<void>;
  onOpenCreateBatch: () => void;
  onLogIntoBatch: (batchId: number) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

export const BatchesPage: React.FC<BatchesPageProps> = ({
  batches,
  clients,
  onClientUpdated,
  onClientsUpdatedMany,
  onClientDeleted,
  onClientsDeletedMany,
  onBatchesChanged,
  onOpenCreateBatch,
  onLogIntoBatch,
  onNotify,
}) => {
  const [activeBatchId, setActiveBatchId] = useState<number | null>(
    batches[0]?.id ?? null
  );
  const [showBatchMenu, setShowBatchMenu] = useState(false);
  const [openRowMenuId, setOpenRowMenuId] = useState<number | null>(null);
  const [moveSubmenuRowId, setMoveSubmenuRowId] = useState<number | null>(null);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [showBulkEdit, setShowBulkEdit] = useState(false);

  // Keep activeBatchId valid when batches list loads/changes
  useEffect(() => {
    if (batches.length === 0) {
      setActiveBatchId(null);
      return;
    }
    if (!activeBatchId || !batches.some((b) => b.id === activeBatchId)) {
      setActiveBatchId(batches[0].id);
    }
  }, [batches, activeBatchId]);

  // Clear selection when switching batches
  useEffect(() => {
    setSelectedIds(new Set());
    setSelectionMode(false);
    setOpenRowMenuId(null);
    setMoveSubmenuRowId(null);
    setShowBatchMenu(false);
  }, [activeBatchId]);

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === activeBatchId) ?? null,
    [batches, activeBatchId]
  );

  const activeEmailClients = useMemo(
    () =>
      clients.filter(
        (c) =>
          !c.is_archived &&
          (c.channel || "email") === "email" &&
          c.status !== "Declined"
      ),
    [clients]
  );

  const batchClients = useMemo(
    () => activeEmailClients.filter((c) => c.batch_id === activeBatchId),
    [activeEmailClients, activeBatchId]
  );

  const otherBatches = useMemo(
    () => batches.filter((b) => b.id !== activeBatchId),
    [batches, activeBatchId]
  );

  const toggleRowSelected = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllInBatch = () => {
    setSelectionMode(true);
    setSelectedIds(new Set(batchClients.map((c) => c.id)));
    setShowBatchMenu(false);
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleSingleMove = async (client: ClientRecord, targetBatchId: number) => {
    try {
      const updated = await updateClient(client.id, { batch_id: targetBatchId });
      onClientUpdated(updated);
      const targetName =
        batches.find((b) => b.id === targetBatchId)?.name || "another batch";
      onNotify(`Moved ${client.company_name} to ${targetName}`, "success");
      setOpenRowMenuId(null);
      setMoveSubmenuRowId(null);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to move client.",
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

  const handleSingleDelete = async (client: ClientRecord) => {
    const confirmed = window.confirm(
      `Delete ${client.company_name} (${client.client_name})? This also removes any attached PDF.`
    );
    if (!confirmed) return;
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

  const handleBulkMove = async (targetBatchId: number) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      const updated = await bulkMoveClients(ids, targetBatchId);
      onClientsUpdatedMany(updated);
      const targetName =
        batches.find((b) => b.id === targetBatchId)?.name || "another batch";
      onNotify(
        `Moved ${ids.length} client${ids.length > 1 ? "s" : ""} to ${targetName}`,
        "success"
      );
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
      onNotify(
        `Deleted ${ids.length} client${ids.length > 1 ? "s" : ""}`,
        "success"
      );
      handleClearSelection();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete clients.",
        "error"
      );
    }
  };

  const handleRenameBatch = async () => {
    if (!activeBatch) return;
    setShowBatchMenu(false);
    const nextName = window.prompt("Rename batch:", activeBatch.name);
    if (!nextName || !nextName.trim() || nextName.trim() === activeBatch.name) {
      return;
    }
    try {
      await renameBatch(activeBatch.id, nextName.trim());
      await onBatchesChanged();
      onNotify(`Renamed batch to ${nextName.trim()}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to rename batch.",
        "error"
      );
    }
  };

  const handleDeleteBatch = async () => {
    if (!activeBatch) return;
    setShowBatchMenu(false);
    if (batches.length <= 1) {
      onNotify("You need at least one batch.", "error");
      return;
    }
    const fallback = otherBatches[0];
    const confirmed = window.confirm(
      `Delete "${activeBatch.name}"? Any clients in it will be safely moved to "${fallback.name}".`
    );
    if (!confirmed) return;
    try {
      await deleteBatch(activeBatch.id);
      await onBatchesChanged();
      setActiveBatchId(fallback.id);
      onNotify(`Deleted "${activeBatch.name}"`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to delete batch.",
        "error"
      );
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Header + New Batch */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Batches
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Organize outreach waves into separate batches. Click any batch to manage, move, or bulk-edit its clients.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCreateBatch}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800"
        >
          <FolderPlus className="h-4 w-4" />
          New Batch
        </button>
      </div>

      {/* Batch Cards Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {batches.map((batch) => {
          const isSelected = batch.id === activeBatchId;
          const itemsInBatch = activeEmailClients.filter(
            (c) => c.batch_id === batch.id
          );
          const linkedInMovedCount = clients.filter(
            (c) => !c.is_archived && c.channel === "linkedin" && c.batch_id === batch.id
          ).length;
          const accepted = itemsInBatch.filter((c) => c.status === "Accepted").length;
          const pipeline = itemsInBatch.reduce(
            (sum, c) =>
              c.status !== "Declined" && c.deal_value_usd
                ? sum + c.deal_value_usd
                : sum,
            0
          );

          return (
            <button
              key={batch.id}
              type="button"
              onClick={() => setActiveBatchId(batch.id)}
              className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                isSelected
                  ? "border-slate-900 bg-slate-900 text-white shadow-md"
                  : "border-slate-200/80 bg-white text-slate-900 shadow-card hover:border-slate-300"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                      isSelected
                        ? "bg-white/15 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    <Layers className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">{batch.name}</div>
                    <div
                      className={`text-xs ${
                        isSelected ? "text-slate-300" : "text-slate-400"
                      }`}
                    >
                      {itemsInBatch.length} email
                      {itemsInBatch.length === 1 ? "" : "s"}
                      {linkedInMovedCount > 0
                        ? ` · ${linkedInMovedCount} LinkedIn`
                        : ""}
                    </div>
                  </div>
                </div>
              </div>

              <div
                className={`mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] ${
                  isSelected
                    ? "border-white/15 text-slate-300"
                    : "border-slate-100 text-slate-500"
                }`}
              >
                <span>{accepted} accepted</span>
                <span className="font-semibold">
                  {pipeline > 0 ? formatCurrency(pipeline) : "$0"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Batch Detail Panel */}
      {activeBatch && (
        <div className="overflow-visible rounded-3xl border border-slate-200/80 bg-white shadow-card">
          {/* Batch Top Bar with Whole-Tab Three Vertical Dots (⋮) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeBatch.name}
                </h2>
                <p className="text-xs text-slate-500">
                  {batchClients.length} logged client
                  {batchClients.length === 1 ? "" : "s"}
                  {selectionMode && selectedIds.size > 0
                    ? ` · ${selectedIds.size} selected`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLogIntoBatch(activeBatch.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Log into {activeBatch.name}
              </button>

              {/* Whole-Batch Three Vertical Dots Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowBatchMenu((prev) => !prev)}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
                  title="Batch options"
                  aria-label="Batch options"
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                {showBatchMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setShowBatchMenu(false)}
                    />
                    <div className="absolute right-0 top-10 z-30 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setShowBatchMenu(false);
                          setShowBulkEdit(true);
                        }}
                        disabled={batchClients.length === 0}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-slate-800 transition hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
                      >
                        <Table2 className="h-3.5 w-3.5 text-blue-600" />
                        Bulk Edit ({batchClients.length})
                      </button>
                      <button
                        type="button"
                        onClick={handleSelectAllInBatch}
                        disabled={batchClients.length === 0}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                      >
                        <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                        Select All Clients ({batchClients.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (selectionMode) handleClearSelection();
                          else setSelectionMode(true);
                          setShowBatchMenu(false);
                        }}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Layers className="h-3.5 w-3.5 text-slate-500" />
                        {selectionMode ? "Exit Selection Mode" : "Select Multiple"}
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={handleRenameBatch}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                      >
                        <Pencil className="h-3.5 w-3.5 text-slate-500" />
                        Rename Batch
                      </button>
                      {batches.length > 1 && (
                        <button
                          type="button"
                          onClick={handleDeleteBatch}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete Batch
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Clients inside this batch */}
          {batchClients.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-slate-700">
                No clients in {activeBatch.name} yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Log a new client into this batch or move existing clients here.
              </p>
              <button
                type="button"
                onClick={() => onLogIntoBatch(activeBatch.id)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Log Client into {activeBatch.name}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {selectionMode && (
                <div className="flex items-center justify-between bg-blue-50/60 px-5 py-2.5 text-xs">
                  <label className="flex cursor-pointer items-center gap-2.5 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={
                        batchClients.length > 0 &&
                        batchClients.every((c) => selectedIds.has(c.id))
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(new Set(batchClients.map((c) => c.id)));
                        } else {
                          setSelectedIds(new Set());
                        }
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    Select all in {activeBatch.name}
                  </label>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="font-medium text-slate-500 hover:text-slate-800"
                  >
                    Done
                  </button>
                </div>
              )}

              {batchClients.map((client) => {
                const days = getDaysWithoutReply(client.date_sent, client.status);
                const fuBadge = getFollowupBadgeMeta(client);
                const isSelected = selectedIds.has(client.id);
                const isMenuOpen = openRowMenuId === client.id;
                const isMoveSubOpen = moveSubmenuRowId === client.id;

                return (
                  <div
                    key={client.id}
                    className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors ${
                      isSelected ? "bg-blue-50/60" : "hover:bg-slate-50/80"
                    }`}
                  >
                    {/* Left: Checkbox + Company / Client */}
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      {selectionMode && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${client.company_name}`}
                          checked={isSelected}
                          onChange={() => toggleRowSelected(client.id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {client.company_name}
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
                          {fuBadge && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${fuBadge.classes}`}
                            >
                              <Repeat className="h-3 w-3" />
                              {fuBadge.label}
                              {fuBadge.sublabel ? ` · ${fuBadge.sublabel}` : ""}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                          <span>{client.client_name}</span>
                          {client.client_email && (
                            <span className="text-slate-400">
                              <EmailAddress email={client.client_email} />
                            </span>
                          )}
                          <span className="text-slate-400">
                            Logged {formatShortDate(client.date_sent)}
                          </span>
                          {client.scheduled_email_date && (
                            <span className="inline-flex items-center gap-1 font-medium text-violet-700">
                              <CalendarClock className="h-3 w-3" />
                              Scheduled {formatShortDate(client.scheduled_email_date)}
                              {client.scheduled_email_time
                                ? ` · ${formatTime12h(client.scheduled_email_time)}`
                                : ""}
                            </span>
                          )}
                          {days !== null && days >= 3 && (
                            <span
                              className={`font-semibold ${
                                days >= 7 ? "text-rose-600" : "text-amber-700"
                              }`}
                            >
                              {days}d no reply
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Deal Value + Per-Client Three Vertical Dots (⋮) */}
                    <div className="flex items-center gap-3">
                      {client.deal_value_usd !== null && (
                        <span className="text-xs font-semibold text-slate-800">
                          {formatCurrency(client.deal_value_usd)}
                        </span>
                      )}

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => {
                            if (isMenuOpen) {
                              setOpenRowMenuId(null);
                              setMoveSubmenuRowId(null);
                            } else {
                              setOpenRowMenuId(client.id);
                              setMoveSubmenuRowId(null);
                            }
                          }}
                          className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                          title="Client actions"
                          aria-label={`Actions for ${client.company_name}`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {isMenuOpen && (
                          <>
                            <div
                              className="fixed inset-0 z-20"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                setMoveSubmenuRowId(null);
                              }}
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
                                onClick={() =>
                                  setMoveSubmenuRowId(
                                    isMoveSubOpen ? null : client.id
                                  )
                                }
                                className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <FolderInput className="h-3.5 w-3.5 text-blue-600" />
                                  Move to batch
                                </span>
                                <span className="text-[10px] text-slate-400">
                                  {isMoveSubOpen ? "▾" : "▸"}
                                </span>
                              </button>

                              {isMoveSubOpen && (
                                <div className="border-y border-slate-100 bg-slate-50/80 py-1">
                                  {otherBatches.length === 0 ? (
                                    <div className="px-4 py-1.5 text-[11px] text-slate-400">
                                      Create another batch first
                                    </div>
                                  ) : (
                                    otherBatches.map((target) => (
                                      <button
                                        key={target.id}
                                        type="button"
                                        onClick={() =>
                                          handleSingleMove(client, target.id)
                                        }
                                        className="flex w-full items-center justify-between px-5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                                      >
                                        <span className="truncate">
                                          {target.name}
                                        </span>
                                      </button>
                                    ))
                                  )}
                                </div>
                              )}

                              <button
                                type="button"
                                onClick={() => handleArchiveClient(client)}
                                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-amber-700 transition hover:bg-amber-50"
                              >
                                <Archive className="h-3.5 w-3.5" />
                                Archive
                              </button>

                              <button
                                type="button"
                                onClick={() => handleSingleDelete(client)}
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
      )}

      {/* Quick Edit Drawer */}
      <EditClientDrawer
        client={editingClient}
        batches={batches}
        onClose={() => setEditingClient(null)}
        onSaved={onClientUpdated}
        onNotify={onNotify}
      />

      {/* Bulk Edit Spreadsheet Modal */}
      {activeBatch && (
        <BulkEditModal
          isOpen={showBulkEdit}
          batchName={activeBatch.name}
          clients={batchClients}
          batches={batches}
          onClose={() => setShowBulkEdit(false)}
          onSaved={onClientsUpdatedMany}
          onNotify={onNotify}
        />
      )}

      {/* Floating Bottom Bulk Action Bar */}
      <BulkActionBar
        selectedCount={selectedIds.size}
        totalCount={batchClients.length}
        batches={batches}
        currentBatchId={activeBatchId}
        onSelectAll={handleSelectAllInBatch}
        onClearSelection={handleClearSelection}
        onMoveToBatch={handleBulkMove}
        onDeleteSelected={handleBulkDelete}
      />
    </div>
  );
};
