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
}

export interface BatchRecord {
  id: number;
  name: string;
  client_count: number;
  created_at: string;
}

export type ClientUpdatePayload = Partial<ClientCreatePayload>;
