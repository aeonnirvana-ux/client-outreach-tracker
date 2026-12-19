import { EmailInput } from "./EmailAddress";
import React, { useEffect, useState } from "react";
import { CalendarClock, Linkedin, Mail, Save, X } from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientRecord,
  ClientStatus,
  DEMO_APP_OPTIONS,
  DemoAppOption,
  OutreachChannel,
  PAYMENT_STATUS_OPTIONS,
  PaymentStatus,
} from "../types";
import { deleteClientPdf, updateClient, uploadClientPdf } from "../api";
import { getTomorrowIso, isScheduledTimeDue } from "../utils";
import { PdfDropzone } from "./PdfDropzone";
import { TimePicker12h } from "./TimePicker12h";

interface EditClientDrawerProps {
  client: ClientRecord | null;
  batches: BatchRecord[];
  onClose: () => void;
  onSaved: (updated: ClientRecord) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

export const EditClientDrawer: React.FC<EditClientDrawerProps> = ({
  client,
  batches,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [companyName, setCompanyName] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [bccEmail, setBccEmail] = useState("");
  const [channel, setChannel] = useState<OutreachChannel>("email");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [demoAppSent, setDemoAppSent] = useState<DemoAppOption>("Northstar-HR");
  const [dateSent, setDateSent] = useState("");
  const [status, setStatus] = useState<ClientStatus>("Sent");
  const [batchId, setBatchId] = useState<number | null>(null);
  const [emailScheduled, setEmailScheduled] = useState(false);
  const [scheduledEmailDate, setScheduledEmailDate] = useState("");
  const [scheduledEmailTime, setScheduledEmailTime] = useState("09:00");
  const [notes, setNotes] = useState("");
  const [planScope, setPlanScope] = useState("");
  const [dealValueUsd, setDealValueUsd] = useState("");
  const [paymentSplit, setPaymentSplit] = useState("");
  const [monthlyRetainerUsd, setMonthlyRetainerUsd] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("Unpaid");
  const [newPdfFile, setNewPdfFile] = useState<File | null>(null);
  const [removeExistingPdf, setRemoveExistingPdf] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!client) return;
    setCompanyName(client.company_name);
    setClientName(client.client_name);
    setClientEmail(client.client_email);
    setCcEmail(client.cc_email || "");
    setBccEmail(client.bcc_email || "");
    setChannel(client.channel || "email");
    setLinkedinUrl(client.linkedin_url || "");
    setDemoAppSent(client.demo_app_sent);
    setDateSent(client.date_sent);
    setStatus(client.status);
    setBatchId(client.batch_id);
    setEmailScheduled(Boolean(client.scheduled_email_date));
    setScheduledEmailDate(client.scheduled_email_date || getTomorrowIso());
    setScheduledEmailTime(client.scheduled_email_time || "09:00");
    setNotes(client.notes);
    setPlanScope(client.plan_scope);
    setDealValueUsd(
      client.deal_value_usd !== null && client.deal_value_usd !== undefined
        ? String(client.deal_value_usd)
        : ""
    );
    setPaymentSplit(client.payment_split);
    setMonthlyRetainerUsd(
      client.monthly_retainer_usd !== null &&
        client.monthly_retainer_usd !== undefined
        ? String(client.monthly_retainer_usd)
        : ""
    );
    setPaymentStatus(client.payment_status);
    setNewPdfFile(null);
    setRemoveExistingPdf(false);
  }, [client]);

  useEffect(() => {
    if (!client) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [client, onClose]);

  if (!client) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const isDueNow =
        emailScheduled &&
        scheduledEmailDate &&
        status === "Scheduled" &&
        isScheduledTimeDue(scheduledEmailDate, scheduledEmailTime);

      let updated = await updateClient(client.id, {
        company_name: companyName.trim(),
        client_name: clientName.trim(),
        client_email: clientEmail.trim(),
        cc_email: ccEmail.trim(),
        bcc_email: bccEmail.trim(),
        channel,
        linkedin_url: linkedinUrl.trim(),
        demo_app_sent: demoAppSent,
        date_sent: isDueNow ? scheduledEmailDate : dateSent,
        status: isDueNow ? "Sent" : status,
        notes: notes.trim(),
        plan_scope: planScope.trim(),
        deal_value_usd: dealValueUsd.trim() ? Number(dealValueUsd) : null,
        payment_split: paymentSplit.trim(),
        monthly_retainer_usd: monthlyRetainerUsd.trim()
          ? Number(monthlyRetainerUsd)
          : null,
        payment_status: paymentStatus,
        scheduled_email_date: emailScheduled && scheduledEmailDate ? scheduledEmailDate : null,
        scheduled_email_time:
          emailScheduled && scheduledEmailDate && scheduledEmailTime
            ? scheduledEmailTime
            : null,
        batch_id: batchId,
      });

      if (newPdfFile) {
        updated = await uploadClientPdf(client.id, newPdfFile);
      } else if (removeExistingPdf && client.pdf_filename) {
        updated = await deleteClientPdf(client.id);
      }

      onSaved(updated);
      onNotify(`Updated ${updated.company_name}`, "success");
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to update client.",
        "error"
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleMoveChannel = async (targetChannel: OutreachChannel) => {
    setIsSaving(true);
    try {
      const updated = await updateClient(client.id, {
        channel: targetChannel,
        linkedin_url: linkedinUrl.trim(),
      });
      onSaved(updated);
      onNotify(
        targetChannel === "linkedin"
          ? `Moved ${updated.company_name} to LinkedIn Outreach`
          : `Moved ${updated.company_name} to Email Outreach`,
        "success"
      );
      onClose();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to move client.",
        "error"
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Edit Client Record
            </h2>
            <p className="text-xs text-slate-500">
              {client.company_name} · #{client.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form
          id="edit-client-form"
          onSubmit={handleSave}
          className="flex-1 space-y-5 overflow-y-auto px-6 py-5"
        >
          {/* Channel Switch Banner: Move to LinkedIn Outreach / Email Outreach */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/50 px-4 py-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
              {channel === "linkedin" ? (
                <>
                  <Linkedin className="h-4 w-4 text-[#0A66C2]" />
                  <span>Currently in <strong>LinkedIn Outreach</strong></span>
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4 text-blue-600" />
                  <span>Currently in <strong>Email Outreach</strong></span>
                </>
              )}
            </div>
            {channel === "email" ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleMoveChannel("linkedin")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A66C2] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#004182] disabled:opacity-50"
              >
                <Linkedin className="h-3.5 w-3.5" />
                Move to LinkedIn Outreach
              </button>
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleMoveChannel("email")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
              >
                <Mail className="h-3.5 w-3.5" />
                Move to Email Outreach
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label-apple">Company Name *</label>
              <input
                type="text"
                required
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="input-apple"
              />
            </div>
            <div>
              <label className="label-apple">Client Name *</label>
              <input
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="input-apple"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label-apple">Main Email (To)</label>
              <EmailInput
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                className="input-apple"
              />
            </div>
            <div>
              <label className="label-apple">Demo App Sent</label>
              <select
                value={demoAppSent}
                onChange={(e) => setDemoAppSent(e.target.value as DemoAppOption)}
                className="input-apple"
              >
                {DEMO_APP_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label-apple">CC Email(s)</label>
              <EmailInput
                type="text"
                value={ccEmail}
                onChange={(e) => setCcEmail(e.target.value)}
                placeholder="Comma-separated CC emails"
                className="input-apple"
              />
            </div>
            <div>
              <label className="label-apple">BCC Email(s)</label>
              <EmailInput
                type="text"
                value={bccEmail}
                onChange={(e) => setBccEmail(e.target.value)}
                placeholder="Comma-separated BCC emails"
                className="input-apple"
              />
            </div>
          </div>

          <div>
            <label className="label-apple">
              LinkedIn Profile URL{" "}
              <span className="font-normal text-slate-400">(for LinkedIn DM)</span>
            </label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://www.linkedin.com/in/..."
              className="input-apple"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label-apple">Date Sent / Logged</label>
              <input
                type="date"
                required
                value={dateSent}
                onChange={(e) => setDateSent(e.target.value)}
                className="input-apple"
              />
            </div>
            <div>
              <label className="label-apple">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ClientStatus)}
                className="input-apple"
              >
                {CLIENT_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Email Scheduled Toggle + Date */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={emailScheduled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEmailScheduled(checked);
                    if (checked) {
                      if (!scheduledEmailDate) {
                        setScheduledEmailDate(getTomorrowIso());
                      }
                      if (!scheduledEmailTime) {
                        setScheduledEmailTime("09:00");
                      }
                      if (
                        status === "Client Logged" ||
                        status === "Drafted" ||
                        status === "Sent"
                      ) {
                        setStatus("Scheduled");
                      }
                    } else if (status === "Scheduled") {
                      setStatus("Client Logged");
                    }
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800">
                  <CalendarClock className="h-3.5 w-3.5 text-blue-600" />
                  Email scheduled
                </span>
              </label>

              {emailScheduled && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    required={emailScheduled}
                    value={scheduledEmailDate}
                    onChange={(e) => {
                      setScheduledEmailDate(e.target.value);
                      if (
                        e.target.value &&
                        (status === "Client Logged" || status === "Drafted" || status === "Sent")
                      ) {
                        setStatus("Scheduled");
                      }
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <TimePicker12h
                    compact
                    ariaLabel="Scheduled email time"
                    value={scheduledEmailTime}
                    onChange={(nextTime) => {
                      setScheduledEmailTime(nextTime);
                      if (
                        status === "Client Logged" ||
                        status === "Drafted" ||
                        status === "Sent"
                      ) {
                        setStatus("Scheduled");
                      }
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="label-apple">Batch</label>
            <select
              value={batchId ?? ""}
              onChange={(e) => setBatchId(Number(e.target.value) || null)}
              className="input-apple"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label-apple">Follow-up / Notes</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input-apple resize-y"
            />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Deal & Payment Details
            </h3>

            <div className="space-y-4">
              <div>
                <label className="label-apple">Plan / Scope Given</label>
                <input
                  type="text"
                  value={planScope}
                  onChange={(e) => setPlanScope(e.target.value)}
                  placeholder="e.g. White-Label Tier 1"
                  className="input-apple"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-apple">Total Deal Value (USD)</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={dealValueUsd}
                      onChange={(e) => setDealValueUsd(e.target.value)}
                      className="input-apple pl-7"
                    />
                  </div>
                </div>
                <div>
                  <label className="label-apple">Payment Split</label>
                  <input
                    type="text"
                    value={paymentSplit}
                    onChange={(e) => setPaymentSplit(e.target.value)}
                    placeholder="e.g. 40/30/30"
                    className="input-apple"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-apple">Monthly Retainer (USD)</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={monthlyRetainerUsd}
                      onChange={(e) => setMonthlyRetainerUsd(e.target.value)}
                      className="input-apple pl-7"
                    />
                  </div>
                </div>
                <div>
                  <label className="label-apple">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as PaymentStatus)
                    }
                    className="input-apple"
                  >
                    {PAYMENT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="label-apple">PDF Attachment</span>
                <PdfDropzone
                  compact
                  selectedFile={newPdfFile}
                  existingFileName={
                    removeExistingPdf ? null : client.pdf_original_name
                  }
                  onSelectFile={(file) => {
                    setNewPdfFile(file);
                    if (file) setRemoveExistingPdf(false);
                  }}
                  onRemoveExisting={() => setRemoveExistingPdf(true)}
                />
              </div>
            </div>
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="edit-client-form"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
};
