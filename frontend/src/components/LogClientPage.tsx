import { EmailInput } from "./EmailAddress";
import React, { useEffect, useState } from "react";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Layers,
  Linkedin,
  Mail,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientCreatePayload,
  ClientRecord,
  ClientStatus,
  DEMO_APP_OPTIONS,
  DemoAppOption,
  OutreachChannel,
  PAYMENT_STATUS_OPTIONS,
  PaymentStatus,
} from "../types";
import { createClient, uploadClientPdf } from "../api";
import { getTodayIso, getTomorrowIso, isScheduledTimeDue } from "../utils";
import { PdfDropzone } from "./PdfDropzone";
import { TimePicker12h } from "./TimePicker12h";

interface LogClientPageProps {
  batches: BatchRecord[];
  selectedBatchId: number | null;
  onSelectBatch: (batchId: number) => void;
  onOpenCreateBatch: () => void;
  onClientCreated: (client: ClientRecord) => void;
  onGoToTable: () => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

const PLAN_PRESETS = [
  "White-Label Tier 1",
  "Custom Portal Tier 2",
  "Enterprise US + India Bundle",
  "Pilot / Trial Setup",
];

const SPLIT_PRESETS = ["40/30/30", "50/50", "100% Upfront", "Monthly"];

export const LogClientPage: React.FC<LogClientPageProps> = ({
  batches,
  selectedBatchId,
  onSelectBatch,
  onOpenCreateBatch,
  onClientCreated,
  onGoToTable,
  onNotify,
}) => {
  const [clientName, setClientName] = useState("");
  const [channel, setChannel] = useState<OutreachChannel>("email");
  const [clientEmail, setClientEmail] = useState("");
  const [ccEmail, setCcEmail] = useState("");
  const [bccEmail, setBccEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [demoAppSent, setDemoAppSent] = useState<DemoAppOption>("Northstar-HR");
  const [dateSent, setDateSent] = useState<string>(getTodayIso());
  const [status, setStatus] = useState<ClientStatus>("Client Logged");
  const [emailScheduled, setEmailScheduled] = useState(false);
  const [scheduledEmailDate, setScheduledEmailDate] = useState<string>(getTomorrowIso());
  const [scheduledEmailTime, setScheduledEmailTime] = useState<string>("09:00");
  const [notes, setNotes] = useState("");

  // Deal & Payment Details
  const [showDealSection, setShowDealSection] = useState(false);
  const [planScope, setPlanScope] = useState("");
  const [dealValueUsd, setDealValueUsd] = useState("");
  const [paymentSplit, setPaymentSplit] = useState("");
  const [monthlyRetainerUsd, setMonthlyRetainerUsd] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("Unpaid");
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastCreated, setLastCreated] = useState<ClientRecord | null>(null);

  // Auto-expand Deal & Payment Details when status is Proposal Sent or Accepted
  useEffect(() => {
    if (status === "Proposal Sent" || status === "Accepted") {
      setShowDealSection(true);
    }
  }, [status]);

  const resetForm = () => {
    setClientName("");
    setClientEmail("");
    setCcEmail("");
    setBccEmail("");
    setLinkedinUrl("");
    setCompanyName("");
    setDemoAppSent("Northstar-HR");
    setDateSent(getTodayIso());
    setStatus("Client Logged");
    setEmailScheduled(false);
    setScheduledEmailDate(getTomorrowIso());
    setScheduledEmailTime("09:00");
    setNotes("");
    setPlanScope("");
    setDealValueUsd("");
    setPaymentSplit("");
    setMonthlyRetainerUsd("");
    setPaymentStatus("Unpaid");
    setPdfFile(null);
    setShowDealSection(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !clientName.trim()) {
      onNotify("Company Name and Client Name are required.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const isDueNow =
        emailScheduled &&
        scheduledEmailDate &&
        isScheduledTimeDue(scheduledEmailDate, scheduledEmailTime);

      const effectiveStatus: ClientStatus = isDueNow
        ? "Sent"
        : emailScheduled &&
          (status === "Client Logged" || status === "Drafted" || status === "Sent")
        ? "Scheduled"
        : status;

      const payload: ClientCreatePayload = {
        client_name: clientName.trim(),
        client_email: channel === "email" ? clientEmail.trim() : "",
        cc_email: channel === "email" ? ccEmail.trim() : "",
        bcc_email: channel === "email" ? bccEmail.trim() : "",
        company_name: companyName.trim(),
        demo_app_sent: demoAppSent,
        date_sent: isDueNow ? scheduledEmailDate : dateSent || getTodayIso(),
        status: effectiveStatus,
        notes: notes.trim(),
        plan_scope: planScope.trim(),
        deal_value_usd: dealValueUsd.trim() ? Number(dealValueUsd) : null,
        payment_split: paymentSplit.trim(),
        monthly_retainer_usd: monthlyRetainerUsd.trim()
          ? Number(monthlyRetainerUsd)
          : null,
        payment_status: paymentStatus,
        scheduled_email_date:
          channel === "email" && emailScheduled && scheduledEmailDate
            ? scheduledEmailDate
            : null,
        scheduled_email_time:
          channel === "email" && emailScheduled && scheduledEmailDate && scheduledEmailTime
            ? scheduledEmailTime
            : null,
        batch_id: selectedBatchId,
        channel,
        linkedin_url: channel === "linkedin" ? linkedinUrl.trim() : "",
      };

      let created = await createClient(payload);

      if (pdfFile) {
        created = await uploadClientPdf(created.id, pdfFile);
      }

      onClientCreated(created);
      setLastCreated(created);
      onNotify(`Logged ${created.company_name}`, "success");
      resetForm();
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to log client.",
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDealStatus = status === "Proposal Sent" || status === "Accepted";

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Log New Client
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Fast, distraction-free outreach entry. Saved instantly to your local SQLite database.
          </p>
        </div>
        {lastCreated && (
          <button
            type="button"
            onClick={onGoToTable}
            className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20 transition hover:bg-emerald-100"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Saved {lastCreated.company_name} — View in Table →
          </button>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card"
      >
        {/* Sticky SELECT BATCH Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-6 py-4 sm:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Select Batch
              </span>
              <span className="text-[11px] text-slate-400">
                Stays locked for every client until you change it
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select Batch"
              value={selectedBatchId ?? ""}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!Number.isNaN(val) && val > 0) onSelectBatch(val);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.client_count})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onOpenCreateBatch}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              New Batch
            </button>
          </div>
        </div>

        {/* Core Outreach Fields */}
        <div className="space-y-5 p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="company-name" className="label-apple">
                Company Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="company-name"
                type="text"
                required
                autoFocus
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Acme Staffing LLC"
                className="input-apple"
              />
            </div>

            <div>
              <label htmlFor="client-name" className="label-apple">
                Client Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="client-name"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Sarah Jenkins"
                className="input-apple"
              />
            </div>
          </div>

          {/* Email Outreach Section */}
          <div
            className={`space-y-4 rounded-2xl border p-4 transition ${
              channel === "email"
                ? "border-slate-200 bg-white"
                : "border-slate-100 bg-slate-50/60 opacity-60"
            }`}
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setChannel("email")}
                className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                <Mail className="h-3.5 w-3.5 text-blue-600" />
                Email Outreach Details
              </button>
              {channel === "email" ? (
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                  Active · Saves to Email Master Table
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setChannel("email")}
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Use Email instead
                </button>
              )}
            </div>

            {channel === "email" && (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="client-email" className="label-apple">
                      Main Email (To)
                    </label>
                    <EmailInput
                      id="client-email"
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="sarah@acmestaffing.com"
                      className="input-apple"
                    />
                  </div>

                  <div>
                    <label htmlFor="demo-app" className="label-apple">
                      Demo App Sent
                    </label>
                    <select
                      id="demo-app"
                      value={demoAppSent}
                      onChange={(e) => setDemoAppSent(e.target.value as DemoAppOption)}
                      className="input-apple"
                    >
                      {DEMO_APP_OPTIONS.map((app) => (
                        <option key={app} value={app}>
                          {app}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cc-email" className="label-apple">
                      CC Email(s){" "}
                      <span className="font-normal text-slate-400">
                        (optional, comma-separated)
                      </span>
                    </label>
                    <EmailInput
                      id="cc-email"
                      type="text"
                      value={ccEmail}
                      onChange={(e) => setCcEmail(e.target.value)}
                      placeholder="ops@acmestaffing.com, vp@acmestaffing.com"
                      className="input-apple"
                    />
                  </div>

                  <div>
                    <label htmlFor="bcc-email" className="label-apple">
                      BCC Email(s){" "}
                      <span className="font-normal text-slate-400">
                        (optional, comma-separated)
                      </span>
                    </label>
                    <EmailInput
                      id="bcc-email"
                      type="text"
                      value={bccEmail}
                      onChange={(e) => setBccEmail(e.target.value)}
                      placeholder="archive@yourcompany.com"
                      className="input-apple"
                    />
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Separate LinkedIn DM Tab right below Email boxes */}
          <div
            className={`rounded-2xl border p-4 transition ${
              channel === "linkedin"
                ? "border-sky-300 bg-sky-50/40 ring-2 ring-sky-500/15"
                : "border-slate-200/80 bg-slate-50/70 hover:border-sky-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setChannel((prev) => (prev === "linkedin" ? "email" : "linkedin"))
                }
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#0A66C2] text-white">
                  <Linkedin className="h-3.5 w-3.5" />
                </span>
                <span>Not an email? Log for LinkedIn DM instead</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setChannel((prev) => (prev === "linkedin" ? "email" : "linkedin"))
                }
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  channel === "linkedin"
                    ? "bg-[#0A66C2] text-white"
                    : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-[#0A66C2]"
                }`}
              >
                {channel === "linkedin"
                  ? "LinkedIn DM Active · Saves to LinkedIn Tab"
                  : "Switch to LinkedIn DM"}
              </button>
            </div>

            {channel === "linkedin" && (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="linkedin-url" className="label-apple">
                    LinkedIn Profile URL <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="linkedin-url"
                    type="url"
                    required={channel === "linkedin"}
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://www.linkedin.com/in/sarah-jenkins/"
                    className="input-apple"
                  />
                </div>
                <div>
                  <label htmlFor="demo-app-li" className="label-apple">
                    Demo App Sent
                  </label>
                  <select
                    id="demo-app-li"
                    value={demoAppSent}
                    onChange={(e) => setDemoAppSent(e.target.value as DemoAppOption)}
                    className="input-apple"
                  >
                    {DEMO_APP_OPTIONS.map((app) => (
                      <option key={app} value={app}>
                        {app}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="date-sent" className="label-apple">
                Date Sent / Logged
              </label>
              <input
                id="date-sent"
                type="date"
                required
                value={dateSent}
                onChange={(e) => setDateSent(e.target.value)}
                className="input-apple"
              />
            </div>

            <div>
              <label htmlFor="status" className="label-apple">
                Current Status
              </label>
              <select
                id="status"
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
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                htmlFor="email-scheduled-toggle"
                className="flex cursor-pointer items-center gap-2.5"
              >
                <input
                  id="email-scheduled-toggle"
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
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800">
                  <CalendarClock className="h-4 w-4 text-blue-600" />
                  Email is scheduled
                </span>
              </label>

              {emailScheduled && (
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="scheduled-email-date"
                    className="text-xs font-medium text-slate-500"
                  >
                    Scheduled for:
                  </label>
                  <input
                    id="scheduled-email-date"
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
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
                  />
                  <TimePicker12h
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
            <label htmlFor="notes" className="label-apple">
              Follow-up / Notes
            </label>
            <textarea
              id="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Key context, LinkedIn/email thread details, or next follow-up angle..."
              className="input-apple resize-y"
            />
          </div>
        </div>

        {/* Conditional Deal & Payment Details */}
        <div className="border-t border-slate-100 bg-slate-50/50">
          <button
            type="button"
            onClick={() => setShowDealSection((prev) => !prev)}
            className="flex w-full items-center justify-between px-6 py-4 text-left transition hover:bg-slate-100/60 sm:px-8"
          >
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                  isDealStatus
                    ? "bg-blue-100 text-blue-700"
                    : "bg-slate-200/70 text-slate-600"
                }`}
              >
                <Briefcase className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Deal & Payment Details
                  </span>
                  {isDealStatus && (
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-inset ring-blue-600/15">
                      Auto-expanded
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Plan/scope, deal value, payment split, retainer, and PDF proposal/agreement
                </p>
              </div>
            </div>
            {showDealSection ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {showDealSection && (
            <div className="space-y-5 border-t border-slate-100 bg-white px-6 py-6 sm:px-8">
              <div>
                <label htmlFor="plan-scope" className="label-apple">
                  Plan / Scope Given
                </label>
                <input
                  id="plan-scope"
                  type="text"
                  value={planScope}
                  onChange={(e) => setPlanScope(e.target.value)}
                  placeholder="e.g. White-Label Tier 1, Custom Portal Tier 2, or custom deliverables"
                  className="input-apple"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {PLAN_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setPlanScope(preset)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="deal-value" className="label-apple">
                    Total Deal Value (USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      id="deal-value"
                      type="number"
                      min="0"
                      step="any"
                      value={dealValueUsd}
                      onChange={(e) => setDealValueUsd(e.target.value)}
                      placeholder="5000"
                      className="input-apple pl-7"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="payment-split" className="label-apple">
                    Payment Split
                  </label>
                  <input
                    id="payment-split"
                    type="text"
                    value={paymentSplit}
                    onChange={(e) => setPaymentSplit(e.target.value)}
                    placeholder="e.g. 40/30/30"
                    className="input-apple"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {SPLIT_PRESETS.map((split) => (
                      <button
                        key={split}
                        type="button"
                        onClick={() => setPaymentSplit(split)}
                        className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        {split}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="retainer" className="label-apple">
                    Monthly Retainer (USD)
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">
                      $
                    </span>
                    <input
                      id="retainer"
                      type="number"
                      min="0"
                      step="any"
                      value={monthlyRetainerUsd}
                      onChange={(e) => setMonthlyRetainerUsd(e.target.value)}
                      placeholder="500"
                      className="input-apple pl-7"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="payment-status" className="label-apple">
                    Payment Status
                  </label>
                  <select
                    id="payment-status"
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
                <span className="label-apple">Proposal / Agreement PDF</span>
                <PdfDropzone
                  selectedFile={pdfFile}
                  onSelectFile={setPdfFile}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:px-8">
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear Form
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            {isSubmitting ? "Saving..." : "Log Client"}
          </button>
        </div>
      </form>
    </div>
  );
};
