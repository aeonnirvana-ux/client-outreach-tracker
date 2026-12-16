import React, { useEffect, useRef, useState } from "react";
import {
  BadgeCheck,
  Building2,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  MapPin,
  Pencil,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  CompanyProfileData,
  CompanyProfileResponse,
  deleteCompanyCertificate,
  fetchCompanyProfile,
  getCompanyCertificateUrl,
  saveCompanyProfile,
  uploadCompanyCertificate,
} from "../api";

interface CompanyProfilePageProps {
  onNotify: (message: string, type?: "success" | "error") => void;
}

function maskSecret(val: string, visibleTail = 4): string {
  if (!val) return "—";
  if (val.length <= visibleTail) return "•".repeat(val.length);
  return `${"•".repeat(val.length - visibleTail)}${val.slice(-visibleTail)}`;
}

export const CompanyProfilePage: React.FC<CompanyProfilePageProps> = ({
  onNotify,
}) => {
  const [data, setData] = useState<CompanyProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSensitive, setShowSensitive] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<CompanyProfileData | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingCert, setUploadingCert] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchCompanyProfile();
      setData(res);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not load company profile.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const copyValue = async (key: string, value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify(`Copied ${label}`, "success");
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify("Could not copy to clipboard.", "error");
    }
  };

  const handleStartEdit = () => {
    if (!data) return;
    setDraft({ ...data.profile, nic_codes: [...(data.profile.nic_codes || [])] });
    setIsEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    try {
      const res = await saveCompanyProfile(draft);
      setData(res);
      setIsEditing(false);
      onNotify("Saved official company profile", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to save company profile.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCertUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCert(true);
    try {
      const res = await uploadCompanyCertificate(file);
      setData(res);
      onNotify("Uploaded Udyam Registration Certificate PDF", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload certificate.",
        "error"
      );
    } finally {
      setUploadingCert(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteCert = async () => {
    if (!window.confirm("Remove the uploaded certificate PDF?")) return;
    try {
      const res = await deleteCompanyCertificate();
      setData(res);
      onNotify("Removed certificate PDF", "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to remove certificate.",
        "error"
      );
    }
  };

  if (loading || !data) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-10 shadow-card">
        <div className="flex items-center gap-3 text-xs font-medium text-slate-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
          <span>Loading official company profile...</span>
        </div>
      </div>
    );
  }

  const p = data.profile;
  const fullAddress = [
    p.address_flat,
    p.address_building,
    p.address_block,
    p.address_road,
    p.address_city,
    p.address_district ? `${p.address_district} - ${p.address_pin}` : p.address_pin,
    p.address_state,
  ]
    .filter(Boolean)
    .join(", ");

  const bankCopyBlock = [
    `Beneficiary: ${p.enterprise_name}`,
    `Bank: ${p.bank_name}`,
    `Account Number: ${p.bank_account}`,
    `IFSC Code: ${p.bank_ifsc}`,
  ].join("\n");

  const CopyBtn: React.FC<{ k: string; val: string; label: string }> = ({
    k,
    val,
    label,
  }) =>
    val ? (
      <button
        type="button"
        onClick={() => copyValue(k, val, label)}
        title={`Copy ${label}`}
        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-200 hover:text-slate-900"
      >
        {copiedKey === k ? (
          <>
            <Check className="h-3 w-3 text-emerald-600" />
            <span className="text-emerald-700">Copied</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            <span>Copy</span>
          </>
        )}
      </button>
    ) : null;

  return (
    <div className="space-y-6">
      {/* Executive Official Header Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-16 items-center justify-center rounded-2xl bg-slate-50 px-4 ring-1 ring-slate-200/80">
              <div className="relative inline-flex items-start">
                <img
                  src="/aeon-logo.png"
                  alt={p.enterprise_name || "AEON"}
                  className="h-9 w-auto object-contain"
                />
                <span className="-ml-0.5 mt-0.5 text-[10px] font-bold tracking-tight text-blue-900">
                  ™
                </span>
              </div>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {(p.enterprise_name || "AEON NIRVANA").replace(/™$/, "")}
                  <sup className="ml-0.5 text-sm font-semibold text-blue-800">™</sup>
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  MSME · Udyam Registered
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-800">
                  {p.udyam_number || "Not set"}
                </span>
                {p.udyam_number && (
                  <CopyBtn
                    k="udyam"
                    val={p.udyam_number}
                    label="Udyam Registration Number"
                  />
                )}
                <span>·</span>
                <span>{p.enterprise_type} Enterprise</span>
                <span>·</span>
                <span>{p.organisation_type}</span>
                <span>·</span>
                <span className="font-medium text-emerald-700">
                  {p.major_activity}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSensitive((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              {showSensitive ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Mask PAN & Bank
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Reveal PAN & Bank
                </>
              )}
            </button>
            {!isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Details
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Edit Mode Form */}
      {isEditing && draft ? (
        <form
          onSubmit={handleSaveEdit}
          className="space-y-5 rounded-3xl border border-blue-200 bg-white p-6 shadow-card"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900">
              Edit Official Company Profile
            </h2>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                ["enterprise_name", "Enterprise Name"],
                ["udyam_number", "Udyam Registration Number"],
                ["owner_name", "Owner / Proprietor Name"],
                ["pan", "PAN"],
                ["gstin", "GSTIN"],
                ["enterprise_type", "Enterprise Type"],
                ["classification_year", "Classification Year"],
                ["organisation_type", "Type of Organisation"],
                ["major_activity", "Major Activity"],
                ["date_of_incorporation", "Date of Incorporation"],
                ["date_of_commencement", "Date of Commencement"],
                ["date_of_registration", "Date of Udyam Registration"],
                ["unit_name", "Head Office / Unit Name"],
                ["email", "Official Email"],
                ["mobile", "Official Mobile"],
                ["address_flat", "Flat / Door No."],
                ["address_building", "Building / Premises"],
                ["address_block", "Block / Plot"],
                ["address_road", "Road / Street"],
                ["address_city", "City / Town"],
                ["address_district", "District"],
                ["address_state", "State"],
                ["address_pin", "PIN Code"],
                ["bank_name", "Bank Name"],
                ["bank_ifsc", "IFSC Code"],
                ["bank_account", "Bank Account Number"],
                ["dic", "District Industries Centre (DIC)"],
                ["msme_dfo", "MSME-DFO"],
              ] as [keyof CompanyProfileData, string][]
            ).map(([field, label]) => (
              <div key={field}>
                <label className="label-apple">{label}</label>
                <input
                  type="text"
                  value={String(draft[field] ?? "")}
                  onChange={(e) =>
                    setDraft({ ...draft, [field]: e.target.value })
                  }
                  className="input-apple"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      ) : (
        <>
          {/* Main 2-Column Info Grid */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Card 1: Registration & Legal Identity */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Enterprise & Registration Identity
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Ministry of MSME · Government of India
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Owner / Proprietor</dt>
                  <dd className="flex items-center gap-2 font-semibold text-slate-900">
                    <span>{p.owner_name || "—"}</span>
                    <CopyBtn k="owner" val={p.owner_name} label="Owner Name" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">PAN</dt>
                  <dd className="flex items-center gap-2 font-mono font-semibold text-slate-900">
                    <span>{showSensitive ? p.pan || "—" : maskSecret(p.pan, 4)}</span>
                    <CopyBtn k="pan" val={p.pan} label="PAN" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">GSTIN</dt>
                  <dd className="flex items-center gap-2 font-semibold text-slate-900">
                    <span>{p.gstin || "No"}</span>
                    {p.gstin && p.gstin.toLowerCase() !== "no" && (
                      <CopyBtn k="gstin" val={p.gstin} label="GSTIN" />
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Classification</dt>
                  <dd className="font-semibold text-slate-900">
                    {p.enterprise_type} ({p.classification_year})
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Date of Incorporation</dt>
                  <dd className="font-semibold text-slate-900">
                    {p.date_of_incorporation || "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Date of Udyam Registration</dt>
                  <dd className="font-semibold text-slate-900">
                    {p.date_of_registration || "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">DIC / MSME-DFO</dt>
                  <dd className="text-right font-medium text-slate-700">
                    {p.dic || "—"} · {p.msme_dfo || "—"}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Card 2: Registered Office & Contact */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Registered Office & Contact
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      {p.unit_name || "Head Office"}
                    </p>
                  </div>
                </div>
                <CopyBtn
                  k="full_addr"
                  val={fullAddress}
                  label="Full Registered Address"
                />
              </div>

              <div className="mb-4 rounded-2xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 ring-1 ring-slate-200/70">
                <div className="font-semibold text-slate-900">
                  {p.unit_name || p.enterprise_name}
                </div>
                <div className="mt-1">{fullAddress || "No address entered yet."}</div>
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Official Email</dt>
                  <dd className="flex items-center gap-2 font-semibold text-slate-900">
                    <span>{p.email || "—"}</span>
                    <CopyBtn k="email" val={p.email} label="Official Email" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Registered Mobile</dt>
                  <dd className="flex items-center gap-2 font-mono font-semibold text-slate-900">
                    <span>{p.mobile || "—"}</span>
                    <CopyBtn k="mobile" val={p.mobile} label="Mobile Number" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Employment Headcount</dt>
                  <dd className="font-semibold text-slate-900">
                    {(p.employees_male || 0) +
                      (p.employees_female || 0) +
                      (p.employees_other || 0)}{" "}
                    Total ({p.employees_male || 0}M · {p.employees_female || 0}F)
                  </dd>
                </div>
              </dl>
            </div>

            {/* Card 3: Official Bank Details */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                    <Landmark className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Official Banking Details
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      For invoices, client payouts & vendor onboarding
                    </p>
                  </div>
                </div>
                <CopyBtn
                  k="bank_all"
                  val={bankCopyBlock}
                  label="All Bank Details"
                />
              </div>

              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Bank Name</dt>
                  <dd className="flex items-center gap-2 font-semibold text-slate-900">
                    <span>{p.bank_name || "—"}</span>
                    <CopyBtn k="bank_name" val={p.bank_name} label="Bank Name" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">IFSC Code</dt>
                  <dd className="flex items-center gap-2 font-mono font-semibold text-slate-900">
                    <span>{p.bank_ifsc || "—"}</span>
                    <CopyBtn k="ifsc" val={p.bank_ifsc} label="IFSC Code" />
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 py-2.5">
                  <dt className="text-slate-500">Account Number</dt>
                  <dd className="flex items-center gap-2 font-mono font-semibold text-slate-900">
                    <span>
                      {showSensitive
                        ? p.bank_account || "—"
                        : maskSecret(p.bank_account, 4)}
                    </span>
                    <CopyBtn
                      k="acct"
                      val={p.bank_account}
                      label="Bank Account Number"
                    />
                  </dd>
                </div>
              </dl>
            </div>

            {/* Card 4: Official Udyam Registration Certificate PDF */}
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Udyam Registration Certificate (PDF)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Stored privately in Cloud Storage (S3) behind your login
                  </p>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleCertUpload}
                className="hidden"
              />

              {data.certificate.has_file ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-2xl bg-emerald-50/60 p-4 ring-1 ring-emerald-200/70">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-emerald-950">
                        {data.certificate.original_name ||
                          "Udyam_Registration_Certificate.pdf"}
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-700">
                        Verified PDF stored in Cloud Bucket
                      </div>
                    </div>
                    <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={getCompanyCertificateUrl(false)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Preview PDF
                    </a>
                    <a
                      href={getCompanyCertificateUrl(true)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingCert}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteCert}
                      className="inline-flex items-center rounded-xl bg-rose-50 px-2.5 py-2 text-rose-600 hover:bg-rose-100"
                      title="Delete PDF"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-7 text-center">
                  <FileText className="mb-2 h-7 w-7 text-slate-400" />
                  <p className="text-xs font-medium text-slate-700">
                    Upload your Udyam Registration Certificate PDF
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    1-click preview & download anytime from desktop or mobile
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingCert}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingCert ? "Uploading..." : "Upload Certificate PDF"}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* National Industry Classification (NIC) Codes */}
          {p.nic_codes && p.nic_codes.length > 0 && (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  National Industry Classification (NIC) Activity Codes
                </h2>
                <p className="text-xs text-slate-500">
                  Registered service categories under Udyam MSME
                </p>
              </div>
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">NIC 2 Digit</th>
                      <th className="px-4 py-2.5">NIC 4 Digit</th>
                      <th className="px-4 py-2.5">NIC 5 Digit</th>
                      <th className="px-4 py-2.5">Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {p.nic_codes.map((nic, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-3 font-semibold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{nic.nic2}</td>
                        <td className="px-4 py-3 text-slate-700">{nic.nic4}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {nic.nic5}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {nic.activity}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
