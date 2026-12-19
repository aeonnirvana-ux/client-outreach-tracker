import { EmailInput } from "./EmailAddress";
import React, { useEffect, useMemo, useRef, useState } from "react";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  Gift,
  Paperclip,
  Plus,
  Printer,
  Receipt,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { ClientRecord, PaymentStatus } from "../types";
import {
  CompanyProfileData,
  fetchCompanyProfile,
  uploadClientPdf,
} from "../api";
import { getTodayIso } from "../utils";

interface PdfStudioPageProps {
  clients: ClientRecord[];
  onClientUpdated: (updated: ClientRecord) => void;
  onNotify: (message: string, type?: "success" | "error") => void;
}

type DocTemplate = "proposal" | "pricing" | "invoice" | "sow" | "nda" | "referral";
type CurrencyCode = "USD" | "INR";

interface LineItem {
  id: string;
  description: string;
  details: string;
  qty: number;
  unitPrice: number;
}

const TEMPLATE_META: Record<
  DocTemplate,
  {
    label: string;
    short: string;
    badge: string;
    defaultCover: boolean;
    icon: React.ReactNode;
  }
> = {
  proposal: {
    label: "Client Proposal & Scope",
    short: "Proposal",
    badge: "CLIENT PROPOSAL & SCOPE",
    defaultCover: true,
    icon: <FileText className="h-4 w-4" />,
  },
  pricing: {
    label: "Pricing & Payment Sheet",
    short: "Pricing",
    badge: "COMMERCIAL QUOTE & PAYMENT PLAN",
    defaultCover: true,
    icon: <FileSpreadsheet className="h-4 w-4" />,
  },
  invoice: {
    label: "Official Invoice / Receipt",
    short: "Invoice",
    badge: "OFFICIAL INVOICE",
    defaultCover: false,
    icon: <Receipt className="h-4 w-4" />,
  },
  sow: {
    label: "Service Agreement / SOW",
    short: "Agreement",
    badge: "STATEMENT OF WORK & AGREEMENT",
    defaultCover: true,
    icon: <FileSignature className="h-4 w-4" />,
  },
  nda: {
    label: "Mutual NDA",
    short: "NDA",
    badge: "MUTUAL NON-DISCLOSURE AGREEMENT",
    defaultCover: true,
    icon: <ShieldCheck className="h-4 w-4" />,
  },
  referral: {
    label: "Client Referral Credit",
    short: "Referral",
    badge: "CLIENT REFERRAL PARTNER PROGRAM",
    defaultCover: true,
    icon: <Gift className="h-4 w-4" />,
  },
};

function formatMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === "INR") {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(safe);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(safe);
}

function formatReadableDate(iso: string): string {
  if (!iso) return "";
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function addDaysIso(iso: string, days: number): string {
  const dt = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return iso;
  dt.setDate(dt.getDate() + days);
  return dt.toISOString().slice(0, 10);
}

const AeonLogoMark: React.FC<{ heightClass?: string; tmSize?: string }> = ({
  heightClass = "h-8",
  tmSize = "text-[9px]",
}) => (
  <span className="inline-flex items-start leading-none">
    <img
      src="/aeon-logo.png"
      alt="AEON"
      className={`${heightClass} w-auto object-contain`}
      crossOrigin="anonymous"
    />
    <span
      className={`-ml-0.5 mt-0.5 font-bold tracking-tight text-[#0B3B8C] ${tmSize}`}
    >
      ™
    </span>
  </span>
);

export const PdfStudioPage: React.FC<PdfStudioPageProps> = ({
  clients,
  onClientUpdated,
  onNotify,
}) => {
  const [company, setCompany] = useState<CompanyProfileData | null>(null);
  const [template, setTemplate] = useState<DocTemplate>("proposal");
  const [includeCover, setIncludeCover] = useState<boolean>(true);
  const [currency, setCurrency] = useState<CurrencyCode>("USD");
  const [selectedClientId, setSelectedClientId] = useState<string>("");

  // Document Metadata
  const today = getTodayIso();
  const [docRef, setDocRef] = useState<string>(
    `AEON-PROP-${today.slice(0, 4)}-001`
  );
  const [issueDate, setIssueDate] = useState<string>(today);
  const [validUntil, setValidUntil] = useState<string>(addDaysIso(today, 14));
  const [docTitle, setDocTitle] = useState<string>(
    "Custom Software & White-Label Platform Proposal"
  );

  // Client Details
  const [clientCompany, setClientCompany] = useState<string>("Acme Corporation");
  const [clientName, setClientName] = useState<string>("Decision Maker");
  const [clientEmail, setClientEmail] = useState<string>("");
  const [demoApp, setDemoApp] = useState<string>("Northstar-HR");

  // Content & Scope
  const [executiveSummary, setExecutiveSummary] = useState<string>(
    "AEON NIRVANA™ will design, configure, and deploy a dedicated, production-ready web platform tailored to your operational workflows — combining modern Apple-grade usability, secure cloud infrastructure, and rapid turnaround."
  );
  const [deliverablesText, setDeliverablesText] = useState<string>(
    [
      "Full white-label branding with your custom domain, logo, and color system",
      "Role-based private authentication, encrypted cloud database & automated daily backups",
      "Custom workflow modules configured specifically for your team's daily operations",
      "End-to-end deployment, live team onboarding walkthrough, and 30-day priority support",
    ].join("\n")
  );
  const [timelineText, setTimelineText] = useState<string>(
    [
      "Week 1 — Discovery, Brand Setup & Architecture Sign-Off",
      "Week 2 — Core Platform Build, Custom Modules & Internal QA",
      "Week 3 — Staging Preview, Client Review & Refinements",
      "Week 4 — Production Launch, Team Handover & Go-Live Support",
    ].join("\n")
  );

  // Commercial / Pricing / Invoice
  const [lineItems, setLineItems] = useState<LineItem[]>([
    {
      id: "1",
      description: "White-Label Platform Setup & Custom Configuration",
      details: "Full branding, custom domain, private database & cloud deployment",
      qty: 1,
      unitPrice: 4500,
    },
    {
      id: "2",
      description: "Team Onboarding, Training & 30-Day Launch Support",
      details: "Live walkthrough, documentation & priority technical support",
      qty: 1,
      unitPrice: 750,
    },
  ]);
  const [taxPercent, setTaxPercent] = useState<number>(0);
  const [paymentSplit, setPaymentSplit] = useState<string>(
    "40% Deposit to Kick Off · 30% on Staging Preview · 30% on Production Launch"
  );
  const [monthlyRetainer, setMonthlyRetainer] = useState<number>(500);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("Unpaid");
  const [includePan, setIncludePan] = useState<boolean>(false);
  const [usdWireNotes, setUsdWireNotes] = useState<string>(
    "International Wire / Wise / SWIFT payment link & routing details provided upon invoice approval (aeon@aeonnirvana.com)."
  );

  // Signatory
  const [founderName, setFounderName] = useState<string>(
    "Tanijya Ravindra Sahare"
  );
  const [founderRole, setFounderRole] = useState<string>(
    "Founder & Proprietor, AEON NIRVANA™"
  );

  // NDA Editable Fields
  const [ndaPurpose, setNdaPurpose] = useState<string>(
    "Evaluating, designing, developing, and deploying custom software, white-label platforms, and related technical services between AEON NIRVANA™ and the Client."
  );
  const [ndaTerm, setNdaTerm] = useState<string>("2 Years from Effective Date");
  const [ndaJurisdiction, setNdaJurisdiction] = useState<string>(
    "Maharashtra, India (or mutually agreed online arbitration)"
  );
  const [ndaAdditionalTerms, setNdaAdditionalTerms] = useState<string>(
    "Upon written request or termination of discussions, each party shall promptly return or permanently destroy all Confidential Information received from the other party."
  );

  // Referral Program Editable Fields ($1,000 / $2,000 customizable inserts)
  const [refStandardCredit, setRefStandardCredit] = useState<number>(1000);
  const [refEnterpriseCredit, setRefEnterpriseCredit] = useState<number>(2000);
  const [refStandardTierLabel, setRefStandardTierLabel] = useState<string>(
    "Standard / White-Label Platform Referral"
  );
  const [refEnterpriseTierLabel, setRefEnterpriseTierLabel] = useState<string>(
    "Enterprise / Custom Portal Referral"
  );
  const [refCode, setRefCode] = useState<string>("AEON-REF-PARTNER");
  const [refEligibleUses, setRefEligibleUses] = useState<string>(
    [
      "Custom workflow modules, dashboards & role-based portal features tailored to your team",
      "Third-party API, CRM, HRIS, Payroll, or Google Workspace / Slack integrations",
      "UI/UX redesigns, branded PDF templates, analytics boards, or mobile optimizations",
      "Priority engineering sprints & white-label upgrades — stackable across multiple referrals",
    ].join("\n")
  );
  const [refTermsNote, setRefTermsNote] = useState<string>(
    "Referral credits unlock immediately once the referred company signs an engagement and completes their initial deposit. Credits are valid for 12 months, stackable with no cap on total referrals, and redeemable toward any AEON NIRVANA™ custom engineering or platform upgrade."
  );

  // Export State
  const [exporting, setExporting] = useState<"download" | "attach" | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchCompanyProfile()
      .then((res) => {
        setCompany(res.profile);
        if (res.profile.owner_name) {
          setFounderName(res.profile.owner_name);
        }
      })
      .catch(() => {
        // fallback defaults
      });
  }, []);

  const handleTemplateChange = (next: DocTemplate) => {
    setTemplate(next);
    setIncludeCover(TEMPLATE_META[next].defaultCover);
    const yr = issueDate.slice(0, 4) || "2026";
    if (next === "proposal") {
      setDocRef(`AEON-PROP-${yr}-001`);
      setDocTitle(`${demoApp} — Custom Platform Proposal`);
    } else if (next === "pricing") {
      setDocRef(`AEON-QUOTE-${yr}-001`);
      setDocTitle(`${demoApp} — Commercial Pricing & Payment Structure`);
    } else if (next === "invoice") {
      setDocRef(`AEON-INV-${yr}-001`);
      setDocTitle(`Official Invoice — ${demoApp}`);
    } else if (next === "sow") {
      setDocRef(`AEON-SOW-${yr}-001`);
      setDocTitle(`Service Agreement & Statement of Work — ${demoApp}`);
    } else if (next === "nda") {
      setDocRef(`AEON-NDA-${yr}-001`);
      setDocTitle(`Mutual Non-Disclosure Agreement (NDA)`);
    } else {
      setDocRef(`AEON-REF-${yr}-001`);
      setDocTitle(
        `Client Referral Partner Program — Earn ${formatMoney(
          refStandardCredit,
          currency
        )} to ${formatMoney(refEnterpriseCredit, currency)} in Customizations`
      );
    }
  };

  const handleSelectClient = (idStr: string) => {
    setSelectedClientId(idStr);
    const client = clients.find((c) => String(c.id) === idStr);
    if (!client) return;

    setClientCompany(client.company_name);
    setClientName(client.client_name);
    setClientEmail(client.client_email || "");
    setDemoApp(client.demo_app_sent || "Northstar-HR");
    setPaymentStatus(client.payment_status || "Unpaid");

    if (client.payment_split) {
      setPaymentSplit(client.payment_split);
    }
    if (client.monthly_retainer_usd != null) {
      setMonthlyRetainer(client.monthly_retainer_usd);
    }
    if (client.deal_value_usd != null && client.deal_value_usd > 0) {
      setLineItems([
        {
          id: "1",
          description:
            client.plan_scope?.trim() ||
            `${client.demo_app_sent} — Custom White-Label Deployment`,
          details: `Tailored implementation for ${client.company_name}`,
          qty: 1,
          unitPrice: client.deal_value_usd,
        },
      ]);
    } else if (client.plan_scope?.trim()) {
      setLineItems((prev) =>
        prev.map((item, idx) =>
          idx === 0 ? { ...item, description: client.plan_scope.trim() } : item
        )
      );
    }

    const prefix =
      template === "invoice"
        ? "AEON-INV"
        : template === "pricing"
        ? "AEON-QUOTE"
        : template === "sow"
        ? "AEON-SOW"
        : template === "nda"
        ? "AEON-NDA"
        : template === "referral"
        ? "AEON-REF"
        : "AEON-PROP";
    setDocRef(`${prefix}-${issueDate.slice(0, 4)}-${String(client.id).padStart(3, "0")}`);
    const shortTag =
      client.company_name
        .replace(/[^A-Za-z0-9]+/g, "")
        .toUpperCase()
        .slice(0, 8) || "PARTNER";
    setRefCode(`AEON-REF-${shortTag}`);
    setDocTitle(
      template === "invoice"
        ? `Official Invoice — ${client.demo_app_sent}`
        : template === "pricing"
        ? `${client.demo_app_sent} — Pricing & Payment Structure`
        : template === "sow"
        ? `Service Agreement & SOW — ${client.demo_app_sent}`
        : template === "nda"
        ? `Mutual Non-Disclosure Agreement (NDA)`
        : template === "referral"
        ? `Client Referral Partner Program — Earn ${formatMoney(
            refStandardCredit,
            currency
          )} to ${formatMoney(refEnterpriseCredit, currency)} in Customizations`
        : `${client.demo_app_sent} — Custom Platform Proposal`
    );

    onNotify(`Auto-filled details for ${client.company_name}`, "success");
  };

  const subtotal = useMemo(
    () => lineItems.reduce((sum, i) => sum + i.qty * i.unitPrice, 0),
    [lineItems]
  );
  const taxAmount = useMemo(
    () => Math.round((subtotal * (taxPercent || 0)) / 100),
    [subtotal, taxPercent]
  );
  const grandTotal = subtotal + taxAmount;

  const deliverablesList = useMemo(
    () =>
      deliverablesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    [deliverablesText]
  );
  const timelineList = useMemo(
    () =>
      timelineText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    [timelineText]
  );

  const registeredAddress = useMemo(() => {
    if (!company) return "New Panvel, Raigad, Maharashtra - 410206, India";
    return [
      company.address_flat,
      company.address_building,
      company.address_block,
      company.address_road,
      company.address_city,
      company.address_district
        ? `${company.address_district} - ${company.address_pin}`
        : company.address_pin,
      company.address_state,
    ]
      .filter(Boolean)
      .join(", ");
  }, [company]);

  const udyamNumber = company?.udyam_number || "UDYAM-MH-27-0296057";
  const officialEmail = company?.email || "aeon@aeonnirvana.com";
  const officialMobile = company?.mobile || "";

  const buildPdfBlob = async (): Promise<{ blob: Blob; filename: string }> => {
    const container = previewContainerRef.current;
    if (!container) throw new Error("Preview not ready.");

    const pageNodes = Array.from(
      container.querySelectorAll<HTMLElement>(".aeon-pdf-page")
    );
    if (pageNodes.length === 0) throw new Error("No PDF pages found.");

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    for (let i = 0; i < pageNodes.length; i++) {
      const node = pageNodes[i];
      const canvas = await html2canvas(node, {
        scale: 2,
        width: 794,
        height: 1123,
        windowWidth: 794,
        windowHeight: 1123,
        useCORS: true,
        backgroundColor: "#FFFFFF",
        logging: false,
      });
      const imgData = canvas.toDataURL("image/png");
      if (i > 0) pdf.addPage("a4", "portrait");

      // Exact A4 proportional fit (210mm x 297mm) with zero distortion
      const pageW = 210;
      const pageH = 297;
      const ratio = Math.min(pageW / canvas.width, pageH / canvas.height);
      const drawW = canvas.width * ratio;
      const drawH = canvas.height * ratio;
      const offsetX = (pageW - drawW) / 2;
      const offsetY = (pageH - drawH) / 2;
      pdf.addImage(imgData, "PNG", offsetX, offsetY, drawW, drawH, undefined, "FAST");
    }

    const safeCo =
      clientCompany.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") ||
      "Client";
    const filename = `AEON_${TEMPLATE_META[template].short}_${safeCo}_${issueDate}.pdf`;
    const blob = pdf.output("blob");
    return { blob, filename };
  };

  const handleDownloadPdf = async () => {
    setExporting("download");
    try {
      const { blob, filename } = await buildPdfBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Downloaded ${filename}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to generate PDF.",
        "error"
      );
    } finally {
      setExporting(null);
    }
  };

  const handleAttachToClient = async () => {
    if (!selectedClientId) {
      onNotify("Select a client first to attach this PDF to their record.", "error");
      return;
    }
    setExporting("attach");
    try {
      const { blob, filename } = await buildPdfBlob();
      const file = new File([blob], filename, { type: "application/pdf" });
      const updated = await uploadClientPdf(Number(selectedClientId), file);
      onClientUpdated(updated);
      onNotify(
        `Attached ${filename} to ${updated.company_name} (saved in Cloud Storage)`,
        "success"
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to attach PDF.",
        "error"
      );
    } finally {
      setExporting(null);
    }
  };

  const handlePrintVectorPdf = () => {
    document.body.classList.add("aeon-printing-pdf");
    const cleanup = () => {
      document.body.classList.remove("aeon-printing-pdf");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.print();
  };

  const addLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        description: "Additional Deliverable / Module",
        details: "",
        qty: 1,
        unitPrice: 0,
      },
    ]);
  };

  const updateLineItem = (id: string, patch: Partial<LineItem>) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const removeLineItem = (id: string) => {
    setLineItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== id) : prev));
  };

  // Compute total page count for footers
  const innerPageCount = template === "proposal" || template === "sow" ? 2 : 1;
  const totalPages = (includeCover ? 1 : 0) + innerPageCount;
  const pageNum = (innerIndex: number) => (includeCover ? 1 + innerIndex : innerIndex);

  const PageHeader: React.FC<{ sectionTitle: string }> = ({ sectionTitle }) => (
    <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
      <div className="flex items-center gap-3">
        <AeonLogoMark heightClass="h-6" tmSize="text-[8px]" />
        <span className="h-4 w-px bg-slate-200" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0B4FD9]">
          {sectionTitle}
        </span>
      </div>
      <div className="text-right text-[10px] text-slate-500">
        <div className="font-mono font-semibold text-slate-800">{docRef}</div>
        <div>{formatReadableDate(issueDate)}</div>
      </div>
    </div>
  );

  const PageFooter: React.FC<{ current: number }> = ({ current }) => (
    <div className="mt-auto flex items-center justify-between border-t border-slate-200/80 pt-3.5 text-[10px] text-slate-400">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-700">AEON NIRVANA™</span>
        <span>·</span>
        <span>MSME {udyamNumber}</span>
        <span>·</span>
        <span>{officialEmail}</span>
      </div>
      <div className="font-medium text-slate-500">
        Page {current} of {totalPages}
      </div>
    </div>
  );

  const activeClientsSorted = useMemo(
    () =>
      [...clients]
        .filter((c) => !c.is_archived)
        .sort((a, b) => a.company_name.localeCompare(b.company_name)),
    [clients]
  );

  return (
    <div className="aeon-print-reset space-y-6">
      {/* Studio Top Bar (hidden during print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B4FD9] to-[#002B7A] text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              AEON NIRVANA™ PDF Studio
            </h1>
            <p className="text-xs text-slate-500">
              Apple Liquid Glass + Royal Blue proposals, pricing sheets, invoices & agreements — auto-filled from your clients.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintVectorPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Vector PDF
          </button>
          <button
            type="button"
            onClick={handleAttachToClient}
            disabled={exporting !== null || !selectedClientId}
            title={
              selectedClientId
                ? "Generate and save directly to this client's Cloud Storage PDF slot"
                : "Select a client first to attach"
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-semibold text-[#0B4FD9] ring-1 ring-inset ring-blue-200 transition hover:bg-blue-100 disabled:opacity-50"
          >
            <Paperclip className="h-3.5 w-3.5" />
            {exporting === "attach" ? "Attaching..." : "Attach to Client (S3)"}
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0B4FD9] to-[#002B7A] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting === "download" ? "Generating PDF..." : "Download PDF"}
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Left Controls | Right Live Liquid Glass A4 Preview */}
      <div className="aeon-print-reset grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* LEFT EDITOR PANEL */}
        <div className="no-print space-y-5 xl:col-span-5">
          {/* 1. Template & Client Auto-Fill */}
          <div className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
            <div>
              <label className="label-apple">1. Choose Document Template</label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(TEMPLATE_META) as DocTemplate[]).map((key) => {
                  const meta = TEMPLATE_META[key];
                  const active = template === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleTemplateChange(key)}
                      className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-xs font-semibold transition ${
                        active
                          ? "border-[#0B4FD9] bg-blue-50/80 text-[#0B3B8C] shadow-xs"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={active ? "text-[#0B4FD9]" : "text-slate-400"}
                      >
                        {meta.icon}
                      </span>
                      <span className="truncate">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="label-apple">
                2. Auto-Fill From Logged Client (Optional)
              </label>
              <select
                value={selectedClientId}
                onChange={(e) => handleSelectClient(e.target.value)}
                className="input-apple"
              >
                <option value="">— Manual / Custom Client —</option>
                {activeClientsSorted.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.company_name} — {c.client_name} ({c.demo_app_sent})
                  </option>
                ))}
              </select>
            </div>

            {/* Currency & Cover Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/70">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500">
                  Currency:
                </span>
                {(["USD", "INR"] as CurrencyCode[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setCurrency(cur)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      currency === cur
                        ? "bg-slate-900 text-white"
                        : "bg-white text-slate-600 ring-1 ring-slate-200"
                    }`}
                  >
                    {cur === "USD" ? "USD ($)" : "INR (₹)"}
                  </button>
                ))}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={includeCover}
                  onChange={(e) => setIncludeCover(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B4FD9]"
                />
                <span>Liquid Glass Cover</span>
              </label>
            </div>
          </div>

          {/* 2. Client & Document Details */}
          <div className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Client & Document Details
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label-apple">Document Title</label>
                <input
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Client Company</label>
                <input
                  type="text"
                  value={clientCompany}
                  onChange={(e) => setClientCompany(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Client Name</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Client Email</label>
                <EmailInput
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Solution / App</label>
                <input
                  type="text"
                  value={demoApp}
                  onChange={(e) => setDemoApp(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Reference #</label>
                <input
                  type="text"
                  value={docRef}
                  onChange={(e) => setDocRef(e.target.value)}
                  className="input-apple font-mono"
                />
              </div>
              <div>
                <label className="label-apple">Issue Date</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">
                  {template === "invoice" ? "Due Date" : "Valid Until"}
                </label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="input-apple"
                />
              </div>
              {template === "invoice" && (
                <div>
                  <label className="label-apple">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) =>
                      setPaymentStatus(e.target.value as PaymentStatus)
                    }
                    className="input-apple"
                  >
                    <option value="Unpaid">Unpaid</option>
                    <option value="Deposit Paid">Deposit Paid</option>
                    <option value="Partially Paid">Partially Paid</option>
                    <option value="Paid in Full">Paid in Full</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* 3. Scope & Timeline (for Proposal / SOW) */}
          {(template === "proposal" || template === "sow") && (
            <div className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Executive Summary, Scope & Timeline
              </h2>
              <div>
                <label className="label-apple">Executive Summary</label>
                <textarea
                  rows={3}
                  value={executiveSummary}
                  onChange={(e) => setExecutiveSummary(e.target.value)}
                  className="input-apple resize-y"
                />
              </div>
              <div>
                <label className="label-apple">
                  Deliverables & Scope (one bullet per line)
                </label>
                <textarea
                  rows={4}
                  value={deliverablesText}
                  onChange={(e) => setDeliverablesText(e.target.value)}
                  className="input-apple resize-y"
                />
              </div>
              <div>
                <label className="label-apple">
                  Timeline & Milestones (one step per line)
                </label>
                <textarea
                  rows={4}
                  value={timelineText}
                  onChange={(e) => setTimelineText(e.target.value)}
                  className="input-apple resize-y"
                />
              </div>
            </div>
          )}

          {/* 3B. NDA Customizable Clauses */}
          {template === "nda" && (
            <div className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                NDA Terms & Confidentiality Clauses
              </h2>
              <div>
                <label className="label-apple">Purpose of Disclosure</label>
                <textarea
                  rows={3}
                  value={ndaPurpose}
                  onChange={(e) => setNdaPurpose(e.target.value)}
                  className="input-apple resize-y"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="label-apple">Confidentiality Term</label>
                  <input
                    type="text"
                    value={ndaTerm}
                    onChange={(e) => setNdaTerm(e.target.value)}
                    className="input-apple"
                  />
                </div>
                <div>
                  <label className="label-apple">Governing Law / Venue</label>
                  <input
                    type="text"
                    value={ndaJurisdiction}
                    onChange={(e) => setNdaJurisdiction(e.target.value)}
                    className="input-apple"
                  />
                </div>
              </div>
              <div>
                <label className="label-apple">Return / Destruction & Extra Clause</label>
                <textarea
                  rows={2}
                  value={ndaAdditionalTerms}
                  onChange={(e) => setNdaAdditionalTerms(e.target.value)}
                  className="input-apple resize-y"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-apple">Authorized Signatory</label>
                  <input
                    type="text"
                    value={founderName}
                    onChange={(e) => setFounderName(e.target.value)}
                    className="input-apple"
                  />
                </div>
                <div>
                  <label className="label-apple">Title</label>
                  <input
                    type="text"
                    value={founderRole}
                    onChange={(e) => setFounderRole(e.target.value)}
                    className="input-apple"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3C. Referral Partner Program Customizable Inserts */}
          {template === "referral" && (
            <div className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Referral Rewards & Customizable Inserts
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-apple">
                    Tier 1 Referral Credit ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={refStandardCredit}
                    onChange={(e) =>
                      setRefStandardCredit(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="input-apple font-semibold"
                  />
                </div>
                <div>
                  <label className="label-apple">
                    Tier 2 / Enterprise Credit ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={100}
                    value={refEnterpriseCredit}
                    onChange={(e) =>
                      setRefEnterpriseCredit(Math.max(0, Number(e.target.value) || 0))
                    }
                    className="input-apple font-semibold"
                  />
                </div>
                <div>
                  <label className="label-apple">Tier 1 Label</label>
                  <input
                    type="text"
                    value={refStandardTierLabel}
                    onChange={(e) => setRefStandardTierLabel(e.target.value)}
                    className="input-apple text-xs"
                  />
                </div>
                <div>
                  <label className="label-apple">Tier 2 Label</label>
                  <input
                    type="text"
                    value={refEnterpriseTierLabel}
                    onChange={(e) => setRefEnterpriseTierLabel(e.target.value)}
                    className="input-apple text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="label-apple">Client&apos;s Unique Referral Code</label>
                <input
                  type="text"
                  value={refCode}
                  onChange={(e) => setRefCode(e.target.value)}
                  className="input-apple font-mono font-semibold"
                />
              </div>
              <div>
                <label className="label-apple">
                  What the Customization Credit Covers (one bullet per line)
                </label>
                <textarea
                  rows={4}
                  value={refEligibleUses}
                  onChange={(e) => setRefEligibleUses(e.target.value)}
                  className="input-apple resize-y text-xs"
                />
              </div>
              <div>
                <label className="label-apple">Program Eligibility & Redemption Terms</label>
                <textarea
                  rows={3}
                  value={refTermsNote}
                  onChange={(e) => setRefTermsNote(e.target.value)}
                  className="input-apple resize-y text-xs"
                />
              </div>
            </div>
          )}

          {/* 4. Line Items & Payment Terms (Commercial templates only) */}
          {template !== "nda" && template !== "referral" && (
          <div className="space-y-3.5 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Commercials & Line Items
              </h2>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3 w-3" /> Add Item
              </button>
            </div>

            <div className="space-y-2.5">
              {lineItems.map((item) => (
                <div
                  key={item.id}
                  className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3"
                >
                  <div className="flex items-start gap-2">
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        updateLineItem(item.id, { description: e.target.value })
                      }
                      placeholder="Item description"
                      className="input-apple flex-1 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => removeLineItem(item.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={item.details}
                      onChange={(e) =>
                        updateLineItem(item.id, { details: e.target.value })
                      }
                      placeholder="Short note (optional)"
                      className="input-apple col-span-6 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) =>
                        updateLineItem(item.id, {
                          qty: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="input-apple col-span-2 py-1.5 text-center text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateLineItem(item.id, {
                          unitPrice: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="input-apple col-span-4 py-1.5 text-right text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="label-apple">Tax / GST (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={taxPercent}
                  onChange={(e) =>
                    setTaxPercent(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">
                  Monthly Retainer ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  value={monthlyRetainer}
                  onChange={(e) =>
                    setMonthlyRetainer(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="input-apple"
                />
              </div>
            </div>

            <div>
              <label className="label-apple">Payment Split / Milestones</label>
              <input
                type="text"
                value={paymentSplit}
                onChange={(e) => setPaymentSplit(e.target.value)}
                className="input-apple"
              />
            </div>

            {currency === "USD" && (
              <div>
                <label className="label-apple">
                  USD International Wire / Wise Instructions
                </label>
                <textarea
                  rows={2}
                  value={usdWireNotes}
                  onChange={(e) => setUsdWireNotes(e.target.value)}
                  className="input-apple resize-y text-xs"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label-apple">Authorized Signatory</label>
                <input
                  type="text"
                  value={founderName}
                  onChange={(e) => setFounderName(e.target.value)}
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Title</label>
                <input
                  type="text"
                  value={founderRole}
                  onChange={(e) => setFounderRole(e.target.value)}
                  className="input-apple"
                />
              </div>
            </div>

            {template === "invoice" && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={includePan}
                  onChange={(e) => setIncludePan(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B4FD9]"
                />
                <span>Include PAN on Official Invoice</span>
              </label>
            )}
          </div>
          )}
        </div>

        {/* RIGHT LIVE A4 LIQUID GLASS PREVIEW */}
        <div className="aeon-print-reset xl:col-span-7">
          <div className="no-print mb-3 flex items-center justify-between px-1">
            <span className="text-xs font-semibold text-slate-500">
              Live A4 Preview ({totalPages} {totalPages === 1 ? "page" : "pages"} · 210 × 297 mm)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0B4FD9]">
              <FileCheck2 className="h-3 w-3" />
              Exact A4 Fit · Liquid Glass
            </span>
          </div>

          <div className="aeon-print-reset overflow-x-auto pb-6">
            <div
              ref={previewContainerRef}
              className="aeon-print-reset mx-auto flex w-[794px] flex-col gap-8"
            >
              {/* ════════════════════════════════════════════════════════════ */}
              {/* COVER PAGE (APPLE LIQUID GLASS + AEON ROYAL BLUE)            */}
              {/* ════════════════════════════════════════════════════════════ */}
              {includeCover && (
                <div
                  className="aeon-pdf-page flex flex-col justify-between rounded-[24px] border border-slate-200/90 p-12 shadow-xl"
                  style={{
                    background:
                      "linear-gradient(145deg, #F7FAFF 0%, #EAF2FF 45%, #F8FBFF 75%, #FFFFFF 100%)",
                  }}
                >
                  {/* Ambient Royal Blue Liquid Glass Glow Orbs */}
                  <div
                    className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(11,79,217,0.22) 0%, rgba(11,79,217,0.06) 45%, rgba(255,255,255,0) 72%)",
                    }}
                  />
                  <div
                    className="pointer-events-none absolute -bottom-28 -left-24 h-[400px] w-[400px] rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(0,43,122,0.16) 0%, rgba(37,99,235,0.06) 45%, rgba(255,255,255,0) 72%)",
                    }}
                  />
                  <div
                    className="pointer-events-none absolute left-1/3 top-1/3 h-[280px] w-[280px] rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(56,189,248,0.12) 0%, rgba(255,255,255,0) 70%)",
                    }}
                  />

                  {/* Top Frosted Glass Brand Bar */}
                  <div
                    className="relative z-10 flex items-center justify-between rounded-2xl px-6 py-4"
                    style={{
                      background: "rgba(255, 255, 255, 0.72)",
                      border: "1.5px solid rgba(255, 255, 255, 0.95)",
                      boxShadow:
                        "0 8px 30px rgba(11, 59, 140, 0.07), inset 0 1px 0 rgba(255,255,255,0.9)",
                    }}
                  >
                    <AeonLogoMark heightClass="h-9" tmSize="text-[11px]" />
                    <span className="rounded-full bg-[#0B4FD9] px-4 py-1.5 text-[10px] font-bold tracking-[0.16em] text-white shadow-sm">
                      {TEMPLATE_META[template].badge}
                    </span>
                  </div>

                  {/* Center Hero Liquid Glass Panel */}
                  <div
                    className="relative z-10 my-auto rounded-[32px] p-10"
                    style={{
                      background: "rgba(255, 255, 255, 0.76)",
                      border: "1.5px solid rgba(255, 255, 255, 0.96)",
                      boxShadow:
                        "0 24px 60px rgba(11, 59, 140, 0.10), inset 0 1px 0 rgba(255,255,255,1)",
                    }}
                  >
                    <div className="inline-flex items-center gap-2 rounded-full bg-blue-50/90 px-3.5 py-1 text-[11px] font-semibold tracking-wider text-[#0B4FD9] ring-1 ring-blue-200/70">
                      <span>PREPARED EXCLUSIVELY FOR</span>
                    </div>

                    <div className="mt-4 text-4xl font-bold tracking-tight text-slate-950">
                      {clientCompany || "Client Company"}
                    </div>

                    <div className="mt-3 h-1 w-20 rounded-full bg-gradient-to-r from-[#0B4FD9] to-[#38BDF8]" />

                    <h2 className="mt-5 text-2xl font-semibold leading-snug text-slate-800">
                      {docTitle}
                    </h2>

                    <p className="mt-3 text-sm leading-relaxed text-slate-600">
                      Attention:{" "}
                      <strong className="text-slate-900">{clientName}</strong>
                      {clientEmail ? ` · ${clientEmail}` : ""}
                    </p>

                    {/* 3 Frosted Glass Metadata Pills */}
                    <div className="mt-8 grid grid-cols-3 gap-4">
                      <div
                        className="rounded-2xl p-4"
                        style={{
                          background: "rgba(248, 251, 255, 0.85)",
                          border: "1px solid rgba(191, 219, 254, 0.8)",
                        }}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Reference
                        </div>
                        <div className="mt-1 font-mono text-xs font-bold text-slate-900">
                          {docRef}
                        </div>
                      </div>
                      <div
                        className="rounded-2xl p-4"
                        style={{
                          background: "rgba(248, 251, 255, 0.85)",
                          border: "1px solid rgba(191, 219, 254, 0.8)",
                        }}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Date Issued
                        </div>
                        <div className="mt-1 text-xs font-bold text-slate-900">
                          {formatReadableDate(issueDate)}
                        </div>
                      </div>
                      <div
                        className="rounded-2xl p-4"
                        style={{
                          background:
                            "linear-gradient(135deg, rgba(11,79,217,0.10), rgba(56,189,248,0.08))",
                          border: "1px solid rgba(147, 197, 253, 0.9)",
                        }}
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0B4FD9]">
                          {template === "nda"
                            ? "Confidentiality Term"
                            : template === "referral"
                            ? "Customization Credit"
                            : "Total Investment"}
                        </div>
                        <div className="mt-1 text-sm font-bold text-[#002B7A]">
                          {template === "nda"
                            ? ndaTerm
                            : template === "referral"
                            ? `${formatMoney(refStandardCredit, currency)} – ${formatMoney(
                                refEnterpriseCredit,
                                currency
                              )}`
                            : formatMoney(grandTotal, currency)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Frosted Glass Official Footer */}
                  <div
                    className="relative z-10 flex items-center justify-between rounded-2xl px-6 py-4"
                    style={{
                      background: "rgba(255, 255, 255, 0.72)",
                      border: "1.5px solid rgba(255, 255, 255, 0.95)",
                      boxShadow: "0 8px 24px rgba(11, 59, 140, 0.06)",
                    }}
                  >
                    <div>
                      <div className="text-xs font-bold tracking-tight text-slate-900">
                        AEON NIRVANA™
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Government of India MSME · {udyamNumber} · {officialEmail}
                      </div>
                    </div>
                    <div className="text-right text-[10px] font-medium text-slate-500">
                      <div>aeonnirvana.com</div>
                      <div>Confidential · Page 1 of {totalPages}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════ */}
              {/* INNER PAGE 1: PROPOSAL / SOW SCOPE OR PRICING / INVOICE      */}
              {/* ════════════════════════════════════════════════════════════ */}
              {(template === "proposal" || template === "sow") && (
                <div className="aeon-pdf-page flex flex-col rounded-[24px] border border-slate-200/90 bg-white p-9 shadow-xl">
                  {/* Subtle top-right ambient Royal Blue tint */}
                  <div
                    className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(11,79,217,0.08) 0%, rgba(255,255,255,0) 70%)",
                    }}
                  />

                  <PageHeader
                    sectionTitle={
                      template === "proposal"
                        ? "Executive Overview & Scope"
                        : "Statement of Work & Deliverables"
                    }
                  />

                  <div className="mt-7 space-y-6">
                    {/* Prepared For Liquid Glass Card */}
                    <div
                      className="grid grid-cols-2 gap-4 rounded-2xl p-5"
                      style={{
                        background:
                          "linear-gradient(135deg, #F8FBFF 0%, #EEF4FF 100%)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          Prepared For
                        </div>
                        <div className="mt-1 text-base font-bold text-slate-900">
                          {clientCompany}
                        </div>
                        <div className="text-xs text-slate-600">
                          {clientName}
                          {clientEmail ? ` · ${clientEmail}` : ""}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          Proposed Solution
                        </div>
                        <div className="mt-1 text-base font-bold text-slate-900">
                          {demoApp}
                        </div>
                        <div className="text-xs text-slate-600">
                          Valid Until: {formatReadableDate(validUntil)}
                        </div>
                      </div>
                    </div>

                    {/* Executive Summary */}
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <span className="h-4 w-1 rounded-full bg-[#0B4FD9]" />
                        {template === "proposal"
                          ? "Executive Summary"
                          : "1. Engagement Overview"}
                      </h3>
                      <p className="mt-2.5 text-xs leading-6 text-slate-600">
                        {executiveSummary}
                      </p>
                    </div>

                    {/* Deliverables */}
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <span className="h-4 w-1 rounded-full bg-[#0B4FD9]" />
                        {template === "proposal"
                          ? "Key Deliverables & Scope"
                          : "2. Scope of Services & Deliverables"}
                      </h3>
                      <div className="mt-3 space-y-2.5">
                        {deliverablesList.map((bullet, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-700"
                          >
                            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0B4FD9]" />
                            <span className="leading-5">{bullet}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Timeline / Milestones */}
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <span className="h-4 w-1 rounded-full bg-[#0B4FD9]" />
                        {template === "proposal"
                          ? "Implementation Timeline"
                          : "3. Delivery Schedule & Milestones"}
                      </h3>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {timelineList.map((step, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-blue-100 bg-white p-3.5 shadow-xs"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                              Milestone {idx + 1}
                            </div>
                            <div className="mt-1 text-xs font-medium leading-5 text-slate-800">
                              {step}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <PageFooter current={pageNum(1)} />
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════ */}
              {/* NDA INNER PAGE (EXACT A4)                                    */}
              {/* ════════════════════════════════════════════════════════════ */}
              {template === "nda" && (
                <div className="aeon-pdf-page flex flex-col rounded-[24px] border border-slate-200/90 bg-white p-9 shadow-xl">
                  <div
                    className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(11,79,217,0.08) 0%, rgba(255,255,255,0) 70%)",
                    }}
                  />
                  <PageHeader sectionTitle="Mutual Non-Disclosure Agreement" />

                  <div className="mt-5 space-y-4">
                    {/* Parties Liquid Glass Box */}
                    <div
                      className="grid grid-cols-2 gap-4 rounded-2xl p-4"
                      style={{
                        background:
                          "linear-gradient(135deg, #F8FBFF 0%, #EEF4FF 100%)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          Party A (Service Provider)
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-900">
                          AEON NIRVANA™
                        </div>
                        <div className="mt-0.5 text-[11px] leading-4 text-slate-600">
                          {registeredAddress}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600">
                          MSME: <strong>{udyamNumber}</strong> · {officialEmail}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          Party B (Client)
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-900">
                          {clientCompany}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-700">
                          Representative: {clientName}
                        </div>
                        {clientEmail && (
                          <div className="text-[11px] text-slate-500">
                            {clientEmail}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          Effective Date: <strong>{formatReadableDate(issueDate)}</strong>
                        </div>
                      </div>
                    </div>

                    {/* Legal Clauses */}
                    <div className="space-y-3 text-[11.5px] leading-5 text-slate-700">
                      <div>
                        <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                          1. Purpose of Disclosure
                        </h3>
                        <p className="mt-1">{ndaPurpose}</p>
                      </div>

                      <div>
                        <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                          2. Definition of Confidential Information
                        </h3>
                        <p className="mt-1">
                          &ldquo;Confidential Information&rdquo; includes all non-public business, technical, financial, client, employee, source code, architecture, pricing, and operational data disclosed by either party in written, electronic, or oral form.
                        </p>
                      </div>

                      <div>
                        <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                          3. Confidentiality Obligations &amp; Non-Use
                        </h3>
                        <p className="mt-1">
                          Each Receiving Party agrees to hold the Disclosing Party&apos;s Confidential Information in strict confidence using at least the same degree of care it uses for its own sensitive information, never disclose it to unauthorized third parties, and use it solely for the Purpose stated above.
                        </p>
                      </div>

                      <div>
                        <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                          <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                          4. Standard Exclusions
                        </h3>
                        <p className="mt-1">
                          Obligations do not apply to information that (a) is or becomes publicly available without breach, (b) was lawfully known prior to disclosure, (c) is independently developed without reference to Confidential Information, or (d) is required to be disclosed by law.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                            5. Term &amp; Survival
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-900">
                            {ndaTerm}
                          </div>
                        </div>
                        <div className="rounded-xl border border-blue-100 bg-blue-50/40 p-3">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                            6. Governing Law &amp; Jurisdiction
                          </div>
                          <div className="mt-1 text-xs font-semibold text-slate-900">
                            {ndaJurisdiction}
                          </div>
                        </div>
                      </div>

                      {ndaAdditionalTerms.trim() && (
                        <div>
                          <h3 className="flex items-center gap-2 text-xs font-bold text-slate-900">
                            <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                            7. Return or Destruction of Information
                          </h3>
                          <p className="mt-1">{ndaAdditionalTerms}</p>
                        </div>
                      )}
                    </div>

                    {/* Dual Signature Block */}
                    <div className="pt-2">
                      <div className="grid grid-cols-2 gap-5">
                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            For AEON NIRVANA™
                          </div>
                          <div className="mt-7 border-b border-slate-300" />
                          <div className="mt-2 text-xs font-bold text-slate-900">
                            {founderName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {founderRole}
                          </div>
                        </div>
                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            For {clientCompany}
                          </div>
                          <div className="mt-7 border-b border-slate-300" />
                          <div className="mt-2 text-xs font-bold text-slate-900">
                            {clientName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Authorized Signatory · Date: ____________
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <PageFooter current={pageNum(1)} />
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════ */}
              {/* CLIENT REFERRAL PARTNER PROGRAM PAGE (EXACT A4)              */}
              {/* ════════════════════════════════════════════════════════════ */}
              {template === "referral" && (
                <div className="aeon-pdf-page flex flex-col rounded-[24px] border border-slate-200/90 bg-white p-9 shadow-xl">
                  <div
                    className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(11,79,217,0.10) 0%, rgba(255,255,255,0) 70%)",
                    }}
                  />
                  <PageHeader sectionTitle="Client Referral Partner Program" />

                  <div className="mt-5 space-y-5">
                    {/* Hero Invitation Banner */}
                    <div
                      className="rounded-2xl p-5"
                      style={{
                        background:
                          "linear-gradient(135deg, #0B3B8C 0%, #0B4FD9 65%, #1D4ED8 100%)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-200">
                            EXCLUSIVE PARTNER INVITATION FOR {clientCompany.toUpperCase()}
                          </div>
                          <div className="mt-1.5 text-xl font-bold text-white">
                            Refer a Company. Unlock{" "}
                            {formatMoney(refStandardCredit, currency)} –{" "}
                            {formatMoney(refEnterpriseCredit, currency)} in Free Customizations.
                          </div>
                          <p className="mt-1 text-xs text-blue-100">
                            Introduce a founder, COO, CPO, or VP in your network to AEON NIRVANA™ and receive instant custom engineering credits for your own platform.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 2 Reward Tier Liquid Glass Cards */}
                    <div className="grid grid-cols-2 gap-4">
                      <div
                        className="rounded-2xl p-5"
                        style={{
                          background:
                            "linear-gradient(145deg, #F8FBFF 0%, #EEF4FF 100%)",
                          border: "1.5px solid #BFDBFE",
                        }}
                      >
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9] ring-1 ring-blue-200">
                          Tier 1 Referral Reward
                        </span>
                        <div className="mt-3 text-3xl font-bold tracking-tight text-[#002B7A]">
                          {formatMoney(refStandardCredit, currency)}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900">
                          {refStandardTierLabel}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-4 text-slate-600">
                          Earned when a company you introduce signs on for a standard white-label platform or core deployment.
                        </p>
                      </div>

                      <div
                        className="rounded-2xl p-5"
                        style={{
                          background:
                            "linear-gradient(145deg, #EEF4FF 0%, #DBEAFE 100%)",
                          border: "1.5px solid #93C5FD",
                        }}
                      >
                        <span className="rounded-full bg-[#0B4FD9] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                          Tier 2 Enterprise Reward
                        </span>
                        <div className="mt-3 text-3xl font-bold tracking-tight text-[#002B7A]">
                          {formatMoney(refEnterpriseCredit, currency)}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900">
                          {refEnterpriseTierLabel}
                        </div>
                        <p className="mt-1.5 text-[11px] leading-4 text-slate-600">
                          Earned when a referred company engages AEON NIRVANA™ for a full custom portal or multi-module build.
                        </p>
                      </div>
                    </div>

                    {/* How It Works (3 Steps) */}
                    <div>
                      <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                        <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                        How It Works in 3 Simple Steps
                      </h3>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          {
                            step: "Step 01",
                            title: "Make an Intro",
                            desc: `Connect us via email (${officialEmail}) or share your code ${refCode}.`,
                          },
                          {
                            step: "Step 02",
                            title: "They Onboard",
                            desc: "Your referred company kicks off their AEON NIRVANA™ platform build.",
                          },
                          {
                            step: "Step 03",
                            title: "Credit Unlocks",
                            desc: `Your ${formatMoney(refStandardCredit, currency)} or ${formatMoney(refEnterpriseCredit, currency)} customization credit is applied immediately.`,
                          },
                        ].map((s) => (
                          <div
                            key={s.step}
                            className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                              {s.step}
                            </div>
                            <div className="mt-1 text-xs font-bold text-slate-900">
                              {s.title}
                            </div>
                            <p className="mt-1 text-[11px] leading-4 text-slate-600">
                              {s.desc}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* What Your Credit Covers */}
                    <div>
                      <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                        <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                        What Your Customization Credit Covers
                      </h3>
                      <div className="space-y-1.5">
                        {refEligibleUses
                          .split("\n")
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .map((item, idx) => (
                            <div
                              key={idx}
                              className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2 text-[11.5px] text-slate-700"
                            >
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B4FD9]" />
                              <span>{item}</span>
                            </div>
                          ))}
                      </div>
                    </div>

                    {/* Partner Code & Program Terms */}
                    <div
                      className="flex items-center justify-between gap-4 rounded-2xl p-4"
                      style={{
                        background: "rgba(248, 251, 255, 0.9)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div className="max-w-[68%]">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          Program Terms
                        </div>
                        <p className="mt-1 text-[11px] leading-4 text-slate-600">
                          {refTermsNote}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white px-4 py-2.5 text-center ring-1 ring-blue-200">
                        <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                          Your Referral Code
                        </div>
                        <div className="mt-0.5 font-mono text-sm font-bold text-[#002B7A]">
                          {refCode}
                        </div>
                      </div>
                    </div>
                  </div>

                  <PageFooter current={pageNum(1)} />
                </div>
              )}

              {/* ════════════════════════════════════════════════════════════ */}
              {/* COMMERCIALS / PRICING / INVOICE / SIGNATURE PAGE             */}
              {/* ════════════════════════════════════════════════════════════ */}
              {template !== "nda" && template !== "referral" && (
              <div className="aeon-pdf-page flex flex-col rounded-[24px] border border-slate-200/90 bg-white p-9 shadow-xl">
                <div
                  className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(11,79,217,0.08) 0%, rgba(255,255,255,0) 70%)",
                  }}
                />

                <PageHeader
                  sectionTitle={
                    template === "invoice"
                      ? "Official Invoice"
                      : template === "pricing"
                      ? "Pricing & Payment Structure"
                      : template === "sow"
                      ? "Commercial Terms & Acceptance"
                      : "Investment & Sign-Off"
                  }
                />

                <div className="mt-6 space-y-5">
                  {/* Bill From / Bill To Card (Invoice & Pricing) */}
                  {(template === "invoice" || template === "pricing") && (
                    <div
                      className="grid grid-cols-2 gap-5 rounded-2xl p-5"
                      style={{
                        background:
                          "linear-gradient(135deg, #F8FBFF 0%, #EEF4FF 100%)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                          From
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-900">
                          AEON NIRVANA™
                        </div>
                        <div className="mt-1 text-[11px] leading-4 text-slate-600">
                          {registeredAddress}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-600">
                          Udyam MSME: <strong className="text-slate-800">{udyamNumber}</strong>
                        </div>
                        {template === "invoice" && includePan && company?.pan && (
                          <div className="text-[11px] text-slate-600">
                            PAN: <strong className="text-slate-800">{company.pan}</strong>
                          </div>
                        )}
                        <div className="text-[11px] text-slate-600">
                          {officialEmail}
                          {officialMobile ? ` · ${officialMobile}` : ""}
                        </div>
                      </div>

                      <div className="flex flex-col justify-between text-right">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                            {template === "invoice" ? "Bill To" : "Prepared For"}
                          </div>
                          <div className="mt-1 text-sm font-bold text-slate-900">
                            {clientCompany}
                          </div>
                          <div className="text-xs text-slate-700">{clientName}</div>
                          {clientEmail && (
                            <div className="text-[11px] text-slate-500">
                              {clientEmail}
                            </div>
                          )}
                        </div>

                        <div className="mt-3 flex flex-col items-end gap-1">
                          {template === "invoice" && (
                            <span
                              className={`inline-flex rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                paymentStatus === "Paid in Full"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : paymentStatus === "Unpaid"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-blue-100 text-blue-800"
                              }`}
                            >
                              {paymentStatus}
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500">
                            {template === "invoice" ? "Due Date:" : "Valid Until:"}{" "}
                            <strong className="text-slate-800">
                              {formatReadableDate(validUntil)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Commercial Itemized Table */}
                  <div>
                    <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-slate-900">
                      <span className="h-4 w-1 rounded-full bg-[#0B4FD9]" />
                      {template === "invoice"
                        ? "Invoice Breakdown"
                        : "Investment Summary"}
                    </h3>
                    <div className="overflow-hidden rounded-2xl border border-slate-200/90">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr
                            style={{
                              background:
                                "linear-gradient(90deg, #0B3B8C 0%, #0B4FD9 100%)",
                            }}
                            className="text-[10px] font-semibold uppercase tracking-wider text-white"
                          >
                            <th className="px-4 py-3">Description</th>
                            <th className="px-3 py-3 text-center">Qty</th>
                            <th className="px-4 py-3 text-right">Rate</th>
                            <th className="px-4 py-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                          {lineItems.map((item) => (
                            <tr key={item.id}>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900">
                                  {item.description}
                                </div>
                                {item.details && (
                                  <div className="mt-0.5 text-[11px] text-slate-500">
                                    {item.details}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-3 text-center text-slate-600">
                                {item.qty}
                              </td>
                              <td className="px-4 py-3 text-right text-slate-600">
                                {formatMoney(item.unitPrice, currency)}
                              </td>
                              <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                {formatMoney(item.qty * item.unitPrice, currency)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {/* Totals Footer */}
                      <div className="flex flex-col items-end gap-1.5 border-t border-slate-200 bg-slate-50/80 px-4 py-3.5 text-xs">
                        <div className="flex w-60 justify-between text-slate-600">
                          <span>Subtotal</span>
                          <span className="font-semibold text-slate-900">
                            {formatMoney(subtotal, currency)}
                          </span>
                        </div>
                        {taxPercent > 0 && (
                          <div className="flex w-60 justify-between text-slate-600">
                            <span>Tax / GST ({taxPercent}%)</span>
                            <span className="font-semibold text-slate-900">
                              {formatMoney(taxAmount, currency)}
                            </span>
                          </div>
                        )}
                        <div className="mt-1 flex w-60 justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#002B7A]">
                          <span>Total ({currency})</span>
                          <span>{formatMoney(grandTotal, currency)}</span>
                        </div>
                        {monthlyRetainer > 0 && (
                          <div className="flex w-60 justify-between text-[11px] text-slate-500">
                            <span>Optional Monthly Retainer</span>
                            <span className="font-semibold text-slate-700">
                              {formatMoney(monthlyRetainer, currency)} / mo
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Payment Structure & Bank / Wire Instructions */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div
                      className="rounded-2xl p-4"
                      style={{
                        background: "rgba(248, 251, 255, 0.9)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                        Payment Schedule & Terms
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-slate-700">
                        {paymentSplit}
                      </p>
                      {template === "sow" && (
                        <p className="mt-2 text-[11px] leading-4 text-slate-500">
                          Upon full payment, all custom deliverables and client-specific configurations transfer to {clientCompany}. Both parties agree to keep proprietary business information strictly confidential.
                        </p>
                      )}
                    </div>

                    <div
                      className="rounded-2xl p-4"
                      style={{
                        background: "rgba(248, 251, 255, 0.9)",
                        border: "1px solid #DBEAFE",
                      }}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#0B4FD9]">
                        {currency === "INR"
                          ? "Official Bank Details (INR)"
                          : "Payment Instructions (USD)"}
                      </div>
                      {currency === "INR" ? (
                        <div className="mt-1.5 space-y-0.5 text-xs text-slate-700">
                          <div>
                            <span className="text-slate-500">Beneficiary:</span>{" "}
                            <strong>AEON NIRVANA™</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Bank:</span>{" "}
                            <strong>{company?.bank_name || "State Bank of India"}</strong>
                          </div>
                          <div>
                            <span className="text-slate-500">Account No:</span>{" "}
                            <strong className="font-mono">
                              {company?.bank_account || "—"}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-500">IFSC Code:</span>{" "}
                            <strong className="font-mono">
                              {company?.bank_ifsc || "—"}
                            </strong>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-1.5 text-xs leading-5 text-slate-700">
                          {usdWireNotes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Dual Signature Block (Proposal / SOW / Pricing) */}
                  {template !== "invoice" && (
                    <div className="pt-3">
                      <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <span className="h-3.5 w-1 rounded-full bg-[#0B4FD9]" />
                        Acceptance & Authorization
                      </h3>
                      <div className="grid grid-cols-2 gap-6">
                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            For AEON NIRVANA™
                          </div>
                          <div className="mt-8 border-b border-slate-300" />
                          <div className="mt-2 text-xs font-bold text-slate-900">
                            {founderName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {founderRole}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Accepted By ({clientCompany})
                          </div>
                          <div className="mt-8 border-b border-slate-300" />
                          <div className="mt-2 text-xs font-bold text-slate-900">
                            {clientName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Authorized Signatory · Date: ____________
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <PageFooter current={pageNum(innerPageCount)} />
              </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
