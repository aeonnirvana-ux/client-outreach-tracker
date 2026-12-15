export const DEMO_APP_OPTIONS = [
  "Northstar-HR",
  "Kestrel HR",
  "Both (US + India)",
  "Health Tracker",
  "Other",
] as const;

export type DemoAppOption = (typeof DEMO_APP_OPTIONS)[number];

export const CLIENT_STATUS_OPTIONS = [
  "Client Logged",
  "Drafted",
  "Scheduled",
  "Sent",
  "Followed Up",
  "Replied",
  "Demo Booked",
  "Proposal Sent",
  "Accepted",
  "Declined",
] as const;

export type ClientStatus = (typeof CLIENT_STATUS_OPTIONS)[number];

export const PAYMENT_STATUS_OPTIONS = [
  "Unpaid",
  "Deposit Paid",
  "Partially Paid",
  "Paid in Full",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUS_OPTIONS)[number];

export type OutreachChannel = "email" | "linkedin";
export type FollowupStage = "" | "primary" | "secondary";
export type FollowupStatus = "" | "Drafted" | "Scheduled" | "Sent";

export interface ClientRecord {
  id: number;
  client_name: string;
  client_email: string;
  cc_email: string;
  bcc_email: string;
  company_name: string;
  demo_app_sent: DemoAppOption;
  date_sent: string;
  status: ClientStatus;
  notes: string;
  plan_scope: string;
  deal_value_usd: number | null;
  payment_split: string;
  monthly_retainer_usd: number | null;
  payment_status: PaymentStatus;
  pdf_filename: string | null;
  pdf_original_name: string | null;
  pdf_uploaded_at: string | null;
  scheduled_email_date: string | null;
  scheduled_email_time: string | null;
  batch_id: number | null;
  batch_name: string | null;
  channel: OutreachChannel;
  linkedin_url: string;
  is_archived: boolean;
  archived_at: string | null;
  followup_stage: FollowupStage;
  followup_status: FollowupStatus;
  followup_scheduled_date: string | null;
  followup_scheduled_time: string | null;
  email_draft_subject: string;
  email_draft_body: string;
  followup_draft_subject: string;
  followup_draft_body: string;
  created_at: string;
  updated_at: string;
}

export interface ClientCreatePayload {
  client_name: string;
  client_email: string;
  cc_email: string;
  bcc_email: string;
  company_name: string;
  demo_app_sent: DemoAppOption;
  date_sent: string;
  status: ClientStatus;
  notes: string;
  plan_scope: string;
  deal_value_usd: number | null;
  payment_split: string;
  monthly_retainer_usd: number | null;
  payment_status: PaymentStatus;
  scheduled_email_date: string | null;
  scheduled_email_time: string | null;
  batch_id: number | null;
  channel?: OutreachChannel;
  linkedin_url?: string;
  is_archived?: boolean;
  followup_stage?: FollowupStage;
  followup_status?: FollowupStatus;
  followup_scheduled_date?: string | null;
  followup_scheduled_time?: string | null;
  email_draft_subject?: string;
  email_draft_body?: string;
  followup_draft_subject?: string;
  followup_draft_body?: string;
}

export interface BatchRecord {
  id: number;
  name: string;
  client_count: number;
  created_at: string;
}

export type VaultLinkCategory = "demo" | "youtube" | "gmail" | "linkedin" | "other";

export interface VaultLink {
  id: number;
  label: string;
  category: VaultLinkCategory;
  url: string;
  notes: string;
  image_url: string;
  sort_order: number;
  created_at: string;
}

export interface VaultFile {
  id: number;
  folder_id: number;
  stored_filename: string;
  original_name: string;
  file_size_bytes: number;
  item_type: "pdf" | "image" | "link";
  mime_type: string;
  link_url: string;
  uploaded_at: string;
}

export interface VaultFolder {
  id: number;
  slot_index: number;
  name: string;
  description: string;
  created_at: string;
  files: VaultFile[];
}

export interface VaultData {
  links: VaultLink[];
  folders: VaultFolder[];
  max_files_per_folder: number;
  max_file_size_mb: number;
}

export type ClientUpdatePayload = Partial<ClientCreatePayload>;
