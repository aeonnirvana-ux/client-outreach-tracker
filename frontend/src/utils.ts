import { ClientRecord, ClientStatus, DemoAppOption, PaymentStatus } from "./types";

export const AWAITING_REPLY_STATUSES = new Set<ClientStatus>([
  "Sent",
  "Followed Up",
  "Proposal Sent",
]);

export function getTodayIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getTomorrowIso(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const year = tomorrow.getFullYear();
  const month = String(tomorrow.getMonth() + 1).padStart(2, "0");
  const day = String(tomorrow.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getDaysWithoutReply(dateSent: string, status: ClientStatus): number | null {
  if (!AWAITING_REPLY_STATUSES.has(status)) {
    return null;
  }
  const parts = dateSent.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return null;
  }
  const sentLocal = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const todayLocal = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = todayLocal.getTime() - sentLocal.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatTime12h(time24: string | null | undefined): string {
  if (!time24) return "";
  const [hStr, mStr] = time24.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

export function isScheduledTimeDue(
  dateStr: string | null | undefined,
  timeStr: string | null | undefined
): boolean {
  if (!dateStr) return false;
  const dParts = dateStr.split("-").map(Number);
  if (dParts.length !== 3 || dParts.some(Number.isNaN)) return false;
  const tParts = (timeStr || "00:00").split(":").map(Number);
  const hh = Number.isNaN(tParts[0]) ? 0 : tParts[0];
  const mm = Number.isNaN(tParts[1]) ? 0 : tParts[1];
  const scheduled = new Date(dParts[0], dParts[1] - 1, dParts[2], hh, mm, 0, 0);
  return Date.now() >= scheduled.getTime();
}

export function getDemoAppBadgeClasses(app: DemoAppOption): string {
  switch (app) {
    case "Northstar-HR":
      return "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/15";
    case "Kestrel HR":
      return "bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/15";
    case "Both (US + India)":
      return "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/15";
    case "Health Tracker":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15";
    default:
      return "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-600/15";
  }
}

export function getStatusSelectClasses(status: ClientStatus): string {
  switch (status) {
    case "Client Logged":
      return "bg-slate-100 text-slate-700 border-slate-200";
    case "Drafted":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "Scheduled":
      return "bg-violet-50 text-violet-800 border-violet-200/80";
    case "Sent":
      return "bg-blue-50 text-blue-700 border-blue-200/80";
    case "Followed Up":
      return "bg-amber-50 text-amber-800 border-amber-200/80";
    case "Replied":
      return "bg-cyan-50 text-cyan-800 border-cyan-200/80";
    case "Demo Booked":
      return "bg-purple-50 text-purple-800 border-purple-200/80";
    case "Proposal Sent":
      return "bg-indigo-50 text-indigo-800 border-indigo-200/80";
    case "Accepted":
      return "bg-emerald-50 text-emerald-800 border-emerald-200/80";
    case "Declined":
      return "bg-rose-50 text-rose-700 border-rose-200/80";
  }
}

export function getPaymentStatusClasses(status: PaymentStatus): string {
  switch (status) {
    case "Paid in Full":
      return "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/15";
    case "Partially Paid":
      return "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/15";
    case "Deposit Paid":
      return "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/15";
    default:
      return "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/15";
  }
}

export function getFollowupBadgeMeta(client: ClientRecord): {
  label: string;
  sublabel: string;
  classes: string;
} | null {
  if (!client.followup_stage || !client.followup_status) return null;
  const stageLabel =
    client.followup_stage === "secondary" ? "2nd Follow-Up" : "1st Follow-Up";
  const datePart = client.followup_scheduled_date
    ? formatShortDate(client.followup_scheduled_date)
    : "";
  const timePart = client.followup_scheduled_time
    ? formatTime12h(client.followup_scheduled_time)
    : "";
  const when = [datePart, timePart].filter(Boolean).join(" · ");

  if (client.followup_status === "Sent") {
    return {
      label: `${stageLabel} Sent`,
      sublabel: when,
      classes:
        "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20",
    };
  }
  if (client.followup_status === "Scheduled") {
    return {
      label: `${stageLabel} Scheduled`,
      sublabel: when,
      classes:
        "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20",
    };
  }
  return {
    label: `${stageLabel} Drafted`,
    sublabel: "",
    classes: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/20",
  };
}

export function computeKpis(clients: ClientRecord[]) {
  let awaitingReply = 0;
  let overdueFollowups = 0;
  let acceptedDeals = 0;
  let totalPipelineValue = 0;
  let acceptedValue = 0;

  for (const client of clients) {
    const days = getDaysWithoutReply(client.date_sent, client.status);
    if (days !== null) {
      awaitingReply += 1;
      if (days >= 3) {
        overdueFollowups += 1;
      }
    }
    if (client.status === "Accepted") {
      acceptedDeals += 1;
      if (client.deal_value_usd) {
        acceptedValue += client.deal_value_usd;
      }
    }
    if (client.status !== "Declined" && client.deal_value_usd) {
      totalPipelineValue += client.deal_value_usd;
    }
  }

  return {
    totalLogged: clients.length,
    awaitingReply,
    overdueFollowups,
    acceptedDeals,
    totalPipelineValue,
    acceptedValue,
  };
}
