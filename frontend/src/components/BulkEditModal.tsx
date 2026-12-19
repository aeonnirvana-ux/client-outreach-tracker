import { EmailInput } from "./EmailAddress";
import React, { useEffect, useState } from "react";
import { Save, Table2, X } from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientRecord,
  ClientStatus,
  DEMO_APP_OPTIONS,
  DemoAppOption,
  PAYMENT_STATUS_OPTIONS,
  PaymentStatus,
} from "../types";
import { bulkUpdateClients, BulkUpdateItem } from "../api";
import { isScheduledTimeDue } from "../utils";
import { TimePicker12h } from "./TimePicker12h";

interface BulkEditModalProps {
  isOpen: boolean;
  batchName: string;
  clients: ClientRecord[];
  batches: BatchRecord[];
  onClose: () => void;
  onSaved: (updated: ClientRecord[]) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

interface EditableRow {
  id: number;
  company_name: string;
  client_name: string;
  client_email: string;
  cc_email: string;
  bcc_email: string;
  demo_app_sent: DemoAppOption;
  date_sent: string;
  scheduled_email_date: string;
  scheduled_email_time: string;
  status: ClientStatus;
  plan_scope: string;
  deal_value_usd: string;
  payment_split: string;
  monthly_retainer_usd: string;
  payment_status: PaymentStatus;
  notes: string;
  batch_id: number | null;
}

function toEditableRow(c: ClientRecord): EditableRow {
  return {
    id: c.id,
    company_name: c.company_name,
    client_name: c.client_name,
    client_email: c.client_email || "",
    cc_email: c.cc_email || "",
    bcc_email: c.bcc_email || "",
    demo_app_sent: c.demo_app_sent,
    date_sent: c.date_sent,
    scheduled_email_date: c.scheduled_email_date || "",
    scheduled_email_time: c.scheduled_email_time || "09:00",
    status: c.status,
    plan_scope: c.plan_scope || "",
    deal_value_usd:
      c.deal_value_usd !== null && c.deal_value_usd !== undefined
        ? String(c.deal_value_usd)
        : "",
    payment_split: c.payment_split || "",
    monthly_retainer_usd:
      c.monthly_retainer_usd !== null && c.monthly_retainer_usd !== undefined
        ? String(c.monthly_retainer_usd)
        : "",
    payment_status: c.payment_status,
    notes: c.notes || "",
    batch_id: c.batch_id,
  };
}

export const BulkEditModal: React.FC<BulkEditModalProps> = ({
  isOpen,
  batchName,
  clients,
  batches,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [dirtyIds, setDirtyIds] = useState<Set<number>>(new Set());
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setRows(clients.map(toEditableRow));
    setDirtyIds(new Set());
  }, [isOpen, clients]);

  if (!isOpen) return null;

  const updateCell = <K extends keyof EditableRow>(
    id: number,
    field: K,
    value: EditableRow[K]
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next: EditableRow = { ...row, [field]: value };

        // Auto-switch status to Scheduled when a scheduled date/time is entered
        if (field === "scheduled_email_date") {
          const dateVal = String(value);
          if (dateVal) {
            if (
              next.status === "Client Logged" ||
              next.status === "Drafted" ||
              next.status === "Sent"
            ) {
              next.status = "Scheduled";
            }
          } else if (next.status === "Scheduled") {
            next.status = "Client Logged";
          }
        }
        if (field === "scheduled_email_time" && next.scheduled_email_date) {
          if (
            next.status === "Client Logged" ||
            next.status === "Drafted" ||
            next.status === "Sent"
          ) {
            next.status = "Scheduled";
          }
        }
        return next;
      })
    );
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleClose = () => {
    if (dirtyIds.size > 0) {
      const ok = window.confirm(
        `You have unsaved edits on ${dirtyIds.size} client${
          dirtyIds.size > 1 ? "s" : ""
        }. Discard changes?`
      );
      if (!ok) return;
    }
    onClose();
  };

  const handleBulkSave = async () => {
    if (dirtyIds.size === 0) {
      onClose();
      return;
    }

    const modifiedRows = rows.filter((r) => dirtyIds.has(r.id));
    for (const r of modifiedRows) {
      if (!r.company_name.trim() || !r.client_name.trim()) {
        onNotify("Company Name and Client Name cannot be empty.", "error");
        return;
      }
    }

    setIsSaving(true);
    try {
      const items: BulkUpdateItem[] = modifiedRows.map((r) => {
        const hasSched = Boolean(r.scheduled_email_date);
        const isDue =
          hasSched &&
          r.status === "Scheduled" &&
          isScheduledTimeDue(r.scheduled_email_date, r.scheduled_email_time);

        return {
          id: r.id,
          company_name: r.company_name.trim(),
          client_name: r.client_name.trim(),
          client_email: r.client_email.trim(),
          cc_email: r.cc_email.trim(),
          bcc_email: r.bcc_email.trim(),
          demo_app_sent: r.demo_app_sent,
          date_sent: isDue ? r.scheduled_email_date : r.date_sent,
          scheduled_email_date: hasSched ? r.scheduled_email_date : null,
          scheduled_email_time: hasSched ? r.scheduled_email_time || "09:00" : null,
          status: isDue ? "Sent" : r.status,
          plan_scope: r.plan_scope.trim(),
          deal_value_usd: r.deal_value_usd.trim()
            ? Number(r.deal_value_usd)
            : null,
          payment_split: r.payment_split.trim(),
          monthly_retainer_usd: r.monthly_retainer_usd.trim()
            ? Number(r.monthly_retainer_usd)
            : null,
          payment_status: r.payment_status,
          notes: r.notes.trim(),
          batch_id: r.batch_id,
        };
      });

      const updated = await bulkUpdateClients(items);
      onSaved(updated);
      onNotify(
        `Saved ${updated.length} client${updated.length === 1 ? "" : "s"}`,
        "success"
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Bulk save failed.",
        "error"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const cellInputClass =
    "w-full rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-300 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/45 p-2 backdrop-blur-sm sm:p-4">
      <div className="flex h-full w-full flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/80 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Table2 className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Bulk Edit — {batchName}
                </h2>
                <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                  {rows.length} rows
                </span>
                {dirtyIds.size > 0 && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                    {dirtyIds.size} edited
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Edit any cells directly in the table below, then click Bulk Save once.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleBulkSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-600 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving
                ? "Saving..."
                : dirtyIds.size > 0
                ? `Bulk Save (${dirtyIds.size})`
                : "Bulk Save"}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              aria-label="Close bulk edit"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Spreadsheet Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-max min-w-full border-collapse text-left">
            <thead className="sticky top-0 z-20 bg-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-600 shadow-sm">
              <tr>
                <th className="sticky left-0 z-30 border-b border-r border-slate-200 bg-slate-100 px-3 py-2.5 w-10 text-center">
                  #
                </th>
                <th className="sticky left-10 z-30 border-b border-r border-slate-200 bg-slate-100 px-3 py-2.5 min-w-[180px]">
                  Company Name *
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[160px]">
                  Client Name *
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[200px]">
                  Main Email (To)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[180px]">
                  CC Email(s)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[180px]">
                  BCC Email(s)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[155px]">
                  Demo App Sent
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[140px]">
                  Status
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[140px]">
                  Date Logged
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[155px]">
                  Scheduled Date
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[185px]">
                  Scheduled Time (AM/PM)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[190px]">
                  Plan / Scope
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[120px]">
                  Deal Value ($)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[120px]">
                  Payment Split
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[120px]">
                  Retainer ($)
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[140px]">
                  Payment Status
                </th>
                <th className="border-b border-r border-slate-200 px-3 py-2.5 min-w-[130px]">
                  Batch
                </th>
                <th className="border-b border-slate-200 px-3 py-2.5 min-w-[240px]">
                  Follow-up / Notes
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200/80 text-xs">
              {rows.map((row, idx) => {
                const isDirty = dirtyIds.has(row.id);
                const rowBg = isDirty ? "bg-blue-50/40" : "bg-white";
                return (
                  <tr key={row.id} className={rowBg}>
                    <td
                      className={`sticky left-0 z-10 border-r border-slate-200 px-2 py-2 text-center font-medium text-slate-400 ${
                        isDirty ? "bg-blue-50" : "bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isDirty && (
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-blue-600"
                            title="Modified"
                          />
                        )}
                        {idx + 1}
                      </div>
                    </td>

                    <td
                      className={`sticky left-10 z-10 border-r border-slate-200 px-2 py-1.5 ${
                        isDirty ? "bg-blue-50" : "bg-white"
                      }`}
                    >
                      <input
                        type="text"
                        value={row.company_name}
                        onChange={(e) =>
                          updateCell(row.id, "company_name", e.target.value)
                        }
                        className={`${cellInputClass} font-semibold`}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="text"
                        value={row.client_name}
                        onChange={(e) =>
                          updateCell(row.id, "client_name", e.target.value)
                        }
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <EmailInput
                        type="email"
                        value={row.client_email}
                        onChange={(e) =>
                          updateCell(row.id, "client_email", e.target.value)
                        }
                        placeholder="name@company.com"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <EmailInput
                        type="text"
                        value={row.cc_email}
                        onChange={(e) =>
                          updateCell(row.id, "cc_email", e.target.value)
                        }
                        placeholder="cc1@co.com, cc2@co.com"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <EmailInput
                        type="text"
                        value={row.bcc_email}
                        onChange={(e) =>
                          updateCell(row.id, "bcc_email", e.target.value)
                        }
                        placeholder="bcc@co.com"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <select
                        value={row.demo_app_sent}
                        onChange={(e) =>
                          updateCell(
                            row.id,
                            "demo_app_sent",
                            e.target.value as DemoAppOption
                          )
                        }
                        className={cellInputClass}
                      >
                        {DEMO_APP_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <select
                        value={row.status}
                        onChange={(e) =>
                          updateCell(
                            row.id,
                            "status",
                            e.target.value as ClientStatus
                          )
                        }
                        className={cellInputClass}
                      >
                        {CLIENT_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="date"
                        value={row.date_sent}
                        onChange={(e) =>
                          updateCell(row.id, "date_sent", e.target.value)
                        }
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <div className="flex items-center gap-1">
                        <input
                          type="date"
                          value={row.scheduled_email_date}
                          onChange={(e) =>
                            updateCell(
                              row.id,
                              "scheduled_email_date",
                              e.target.value
                            )
                          }
                          className={cellInputClass}
                        />
                        {row.scheduled_email_date && (
                          <button
                            type="button"
                            onClick={() =>
                              updateCell(row.id, "scheduled_email_date", "")
                            }
                            className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                            title="Clear scheduled date"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      {row.scheduled_email_date ? (
                        <TimePicker12h
                          compact
                          value={row.scheduled_email_time}
                          onChange={(t) =>
                            updateCell(row.id, "scheduled_email_time", t)
                          }
                        />
                      ) : (
                        <span className="px-2 text-[11px] text-slate-300">
                          Set date first
                        </span>
                      )}
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="text"
                        value={row.plan_scope}
                        onChange={(e) =>
                          updateCell(row.id, "plan_scope", e.target.value)
                        }
                        placeholder="e.g. White-Label Tier 1"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.deal_value_usd}
                        onChange={(e) =>
                          updateCell(row.id, "deal_value_usd", e.target.value)
                        }
                        placeholder="0"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="text"
                        value={row.payment_split}
                        onChange={(e) =>
                          updateCell(row.id, "payment_split", e.target.value)
                        }
                        placeholder="40/30/30"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={row.monthly_retainer_usd}
                        onChange={(e) =>
                          updateCell(
                            row.id,
                            "monthly_retainer_usd",
                            e.target.value
                          )
                        }
                        placeholder="0"
                        className={cellInputClass}
                      />
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <select
                        value={row.payment_status}
                        onChange={(e) =>
                          updateCell(
                            row.id,
                            "payment_status",
                            e.target.value as PaymentStatus
                          )
                        }
                        className={cellInputClass}
                      >
                        {PAYMENT_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="border-r border-slate-200 px-2 py-1.5">
                      <select
                        value={row.batch_id ?? ""}
                        onChange={(e) =>
                          updateCell(
                            row.id,
                            "batch_id",
                            Number(e.target.value) || null
                          )
                        }
                        className={cellInputClass}
                      >
                        {batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={row.notes}
                        onChange={(e) =>
                          updateCell(row.id, "notes", e.target.value)
                        }
                        placeholder="Notes..."
                        className={cellInputClass}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
