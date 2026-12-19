import {
  BatchRecord,
  ClientCreatePayload,
  ClientRecord,
  ClientUpdatePayload,
  VaultData,
  VaultFile,
  VaultFolder,
  VaultLink,
  VaultLinkCategory,
} from "./types";

async function parseError(res: Response): Promise<string> {
  if (res.status === 401 && !res.url.includes("/api/auth/")) {
    window.dispatchEvent(new Event("outreach-auth-required"));
  }
  try {
    const data = await res.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((item: { msg?: string }) => item.msg || "Validation error").join(", ");
    }
  } catch {
    // ignore
  }
  return `Request failed (${res.status})`;
}

// ── Auth & Backup API ────────────────────────────────────────────────────────

export interface AuthStatus {
  needs_setup: boolean;
  authenticated: boolean;
  email: string;
  db_engine: string;
  storage_engine: string;
}

export interface CloudBackupItem {
  key: string;
  size_bytes: number;
  last_modified: string;
}

export interface BackupStatus {
  db_engine: string;
  storage_engine: string;
  s3_enabled: boolean;
  last_backup_at: string | null;
  clients_count: number;
  batches_count: number;
  cloud_backups: CloudBackupItem[];
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch("/api/auth/status");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function setupPassword(password: string): Promise<{ ok: boolean; authenticated: boolean; email: string }> {
  const res = await fetch("/api/auth/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function loginPassword(password: string): Promise<{ ok: boolean; authenticated: boolean; email: string }> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function logoutSession(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

export async function logoutAllSessions(): Promise<void> {
  await fetch("/api/auth/logout-all", { method: "POST" });
}

export async function fetchBackupStatus(): Promise<BackupStatus> {
  const res = await fetch("/api/backup/status");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function runCloudBackup(): Promise<{
  ok: boolean;
  backed_up_at: string;
  storage: string;
  key: string;
  size_bytes: number;
  counts: { clients: number; batches: number };
}> {
  const res = await fetch("/api/backup/run", { method: "POST" });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getDownloadBackupUrl(): string {
  return "/api/backup/download";
}

export async function fetchBatches(): Promise<BatchRecord[]> {
  const res = await fetch("/api/batches");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function createBatch(name: string): Promise<BatchRecord> {
  const res = await fetch("/api/batches", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function renameBatch(id: number, name: string): Promise<BatchRecord> {
  const res = await fetch(`/api/batches/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteBatch(id: number): Promise<void> {
  const res = await fetch(`/api/batches/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function bulkMoveClients(
  clientIds: number[],
  targetBatchId: number
): Promise<ClientRecord[]> {
  const res = await fetch("/api/clients/bulk-move", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_ids: clientIds,
      target_batch_id: targetBatchId,
    }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function bulkDeleteClients(clientIds: number[]): Promise<void> {
  const res = await fetch("/api/clients/bulk-delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_ids: clientIds }),
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export interface BulkUpdateItem extends ClientUpdatePayload {
  id: number;
}

export async function bulkUpdateClients(
  items: BulkUpdateItem[]
): Promise<ClientRecord[]> {
  const res = await fetch("/api/clients/bulk-update", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function fetchClients(): Promise<ClientRecord[]> {
  const tzOffset = -new Date().getTimezoneOffset();
  const res = await fetch(`/api/clients?tz_offset=${tzOffset}`);
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function createClient(payload: ClientCreatePayload): Promise<ClientRecord> {
  const res = await fetch("/api/clients", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function updateClient(
  id: number,
  payload: ClientUpdatePayload
): Promise<ClientRecord> {
  const res = await fetch(`/api/clients/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteClient(id: number): Promise<void> {
  const res = await fetch(`/api/clients/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function uploadClientPdf(id: number, file: File): Promise<ClientRecord> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`/api/clients/${id}/pdf`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteClientPdf(id: number): Promise<ClientRecord> {
  const res = await fetch(`/api/clients/${id}/pdf`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getPdfPreviewUrl(id: number, cacheBust?: string | null): string {
  const suffix = cacheBust ? `?v=${encodeURIComponent(cacheBust)}` : "";
  return `/api/clients/${id}/pdf${suffix}`;
}

export function getPdfDownloadUrl(id: number): string {
  return `/api/clients/${id}/pdf?download=1`;
}

export function getExportCsvUrl(): string {
  return "/api/export/csv";
}

export function getExportSheetsUrl(): string {
  return "/api/export/sheets";
}

// ── Vault API ────────────────────────────────────────────────────────────────

export async function fetchVault(): Promise<VaultData> {
  const res = await fetch("/api/vault");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function createVaultLink(payload: {
  label: string;
  category: VaultLinkCategory;
  url: string;
  notes: string;
  image_url?: string;
}): Promise<VaultLink> {
  const res = await fetch("/api/vault/links", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function updateVaultLink(
  id: number,
  payload: Partial<{
    label: string;
    category: VaultLinkCategory;
    url: string;
    notes: string;
    image_url: string;
  }>
): Promise<VaultLink> {
  const res = await fetch(`/api/vault/links/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteVaultLink(id: number): Promise<void> {
  const res = await fetch(`/api/vault/links/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await parseError(res));
}

export async function uploadVaultLinkImage(
  linkId: number,
  file: File
): Promise<VaultLink> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`/api/vault/links/${linkId}/image`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function updateVaultFolder(
  id: number,
  payload: { name?: string; description?: string }
): Promise<VaultFolder> {
  const res = await fetch(`/api/vault/folders/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function uploadVaultFile(
  folderId: number,
  file: File
): Promise<VaultFile> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`/api/vault/folders/${folderId}/files`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function addVaultFolderLink(
  folderId: number,
  url: string,
  title: string = ""
): Promise<VaultFile> {
  const res = await fetch(`/api/vault/folders/${folderId}/links`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, title }),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteVaultFile(fileId: number): Promise<void> {
  const res = await fetch(`/api/vault/files/${fileId}`, { method: "DELETE" });
  if (!res.ok) throw new Error(await parseError(res));
}

export function getVaultFilePreviewUrl(fileId: number): string {
  return `/api/vault/files/${fileId}`;
}

export function getVaultFileDownloadUrl(fileId: number): string {
  return `/api/vault/files/${fileId}?download=1`;
}

// ── Company Profile API ──────────────────────────────────────────────────────

export interface NicCodeItem {
  nic2: string;
  nic4: string;
  nic5: string;
  activity: string;
}

export interface CompanyProfileData {
  enterprise_name: string;
  udyam_number: string;
  enterprise_type: string;
  classification_year: string;
  classification_date: string;
  organisation_type: string;
  major_activity: string;
  owner_name: string;
  pan: string;
  gstin: string;
  social_category: string;
  gender: string;
  specially_abled: string;
  date_of_incorporation: string;
  date_of_commencement: string;
  date_of_registration: string;
  unit_name: string;
  address_flat: string;
  address_building: string;
  address_block: string;
  address_road: string;
  address_city: string;
  address_district: string;
  address_state: string;
  address_pin: string;
  mobile: string;
  email: string;
  bank_name: string;
  bank_ifsc: string;
  bank_account: string;
  employees_male: number;
  employees_female: number;
  employees_other: number;
  dic: string;
  msme_dfo: string;
  nic_codes: NicCodeItem[];
  notes: string;
}

export interface CompanyProfileResponse {
  profile: CompanyProfileData;
  certificate: {
    has_file: boolean;
    original_name: string | null;
    uploaded_at: string | null;
  };
}

export async function fetchCompanyProfile(): Promise<CompanyProfileResponse> {
  const res = await fetch("/api/company-profile");
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function saveCompanyProfile(
  profile: CompanyProfileData
): Promise<CompanyProfileResponse> {
  const res = await fetch("/api/company-profile", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function uploadCompanyCertificate(
  file: File
): Promise<CompanyProfileResponse> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/company-profile/certificate", {
    method: "POST",
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export async function deleteCompanyCertificate(): Promise<CompanyProfileResponse> {
  const res = await fetch("/api/company-profile/certificate", {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

export function getCompanyCertificateUrl(download = false): string {
  return download
    ? "/api/company-profile/certificate?download=1"
    : "/api/company-profile/certificate";
}

export type VerificationStatus = "verified" | "unverified";
export type VerificationMap = Record<string, VerificationStatus>;
export type VerificationChanges = Partial<Record<VerificationStatus | "clear", string[]>>;

export async function emailVerifications(changes?: VerificationChanges): Promise<VerificationMap> {
  const res = await fetch("/api/email-verifications", changes && {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}
