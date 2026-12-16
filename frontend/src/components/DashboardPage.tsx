import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Archive,
  Ban,
  BarChart3,
  CalendarClock,
  Clock,
  DollarSign,
  Layers,
  Linkedin,
  Mail,
  MailCheck,
  PieChart as PieChartIcon,
  Repeat,
  Send,
  TrendingUp,
  Users,
} from "lucide-react";
import {
  BatchRecord,
  CLIENT_STATUS_OPTIONS,
  ClientRecord,
  ClientStatus,
  DEMO_APP_OPTIONS,
} from "../types";
import {
  formatCurrency,
  formatShortDate,
  formatTime12h,
  getDaysWithoutReply,
  getTodayIso,
  getTomorrowIso,
  isScheduledTimeDue,
} from "../utils";

interface DashboardPageProps {
  clients: ClientRecord[];
  batches: BatchRecord[];
}

const SENT_STATUSES = new Set<ClientStatus>([
  "Sent",
  "Followed Up",
  "Replied",
  "Demo Booked",
  "Proposal Sent",
  "Accepted",
]);

const REPLIED_STATUSES = new Set<ClientStatus>([
  "Replied",
  "Demo Booked",
  "Proposal Sent",
  "Accepted",
]);

const STATUS_BAR_COLORS: Record<ClientStatus, string> = {
  "Client Logged": "bg-slate-400",
  Drafted: "bg-slate-500",
  Scheduled: "bg-violet-500",
  Sent: "bg-blue-500",
  "Followed Up": "bg-amber-500",
  Replied: "bg-cyan-500",
  "Demo Booked": "bg-purple-500",
  "Proposal Sent": "bg-indigo-500",
  Accepted: "bg-emerald-500",
  Declined: "bg-rose-500",
};

function hasValidEmail(c: ClientRecord): boolean {
  const e = (c.client_email || "").trim();
  return e.includes("@") && e.includes(".");
}

interface DonutSlice {
  label: string;
  value: number;
  color: string;
}

const SvgDonutChart: React.FC<{
  slices: DonutSlice[];
  size?: number;
  strokeWidth?: number;
  centerLabel?: string;
  centerValue?: string | number;
}> = ({ slices, size = 148, strokeWidth = 22, centerLabel, centerValue }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          stroke="#F1F5F9"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          slices
            .filter((s) => s.value > 0)
            .map((slice) => {
              const frac = slice.value / total;
              const dash = frac * circumference;
              const offset = -cumulative * circumference;
              cumulative += frac;
              return (
                <circle
                  key={slice.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="transparent"
                  stroke={slice.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                  className="transition-all duration-500"
                >
                  <title>{`${slice.label}: ${slice.value} (${Math.round(
                    frac * 100
                  )}%)`}</title>
                </circle>
              );
            })}
      </svg>
      {(centerValue !== undefined || centerLabel) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {centerValue !== undefined && (
            <span className="text-lg font-bold tracking-tight text-slate-900">
              {centerValue}
            </span>
          )}
          {centerLabel && (
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
              {centerLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

const SvgLineChart: React.FC<{
  points: { label: string; total: number; email: number; linkedin: number }[];
  height?: number;
}> = ({ points, height = 165 }) => {
  const width = 560;
  const padX = 28;
  const padTop = 18;
  const padBottom = 26;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(1, ...points.map((p) => p.total));

  const coords = points.map((p, idx) => {
    const x =
      points.length > 1
        ? padX + (idx / (points.length - 1)) * chartW
        : padX + chartW / 2;
    const y = padTop + chartH - (p.total / maxVal) * chartH;
    return { ...p, x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(
          padTop + chartH
        ).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(
          1
        )} Z`
      : "";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full overflow-visible"
    >
      <defs>
        <linearGradient id="outreachAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2563EB" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {/* Horizontal grid lines */}
      {[0, 0.5, 1].map((t) => {
        const y = padTop + chartH - t * chartH;
        const val = Math.round(t * maxVal);
        return (
          <g key={t}>
            <line
              x1={padX}
              y1={y}
              x2={width - padX}
              y2={y}
              stroke="#E2E8F0"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <text
              x={padX - 6}
              y={y + 3}
              textAnchor="end"
              className="fill-slate-400 text-[9px]"
            >
              {val}
            </text>
          </g>
        );
      })}

      {/* Area fill */}
      {areaPath && <path d={areaPath} fill="url(#outreachAreaGrad)" />}

      {/* Line stroke */}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke="#2563EB"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Data points + x labels */}
      {coords.map((c, idx) => (
        <g key={c.label}>
          <circle
            cx={c.x}
            cy={c.y}
            r={c.total > 0 ? 4 : 2.5}
            fill={c.total > 0 ? "#2563EB" : "#CBD5E1"}
            stroke="#FFFFFF"
            strokeWidth="1.5"
          >
            <title>{`${c.label}: ${c.total} total (${c.email} Email, ${c.linkedin} LinkedIn)`}</title>
          </circle>
          {(idx % 2 === 0 || idx === coords.length - 1) && (
            <text
              x={c.x}
              y={height - 6}
              textAnchor="middle"
              className="fill-slate-400 text-[9px]"
            >
              {c.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
};

const MiniSparkline: React.FC<{ values: number[]; color?: string }> = ({
  values,
  color = "#2563EB",
}) => {
  const width = 120;
  const height = 32;
  const maxVal = Math.max(1, ...values);
  const pts = values
    .map((v, i) => {
      const x = values.length > 1 ? (i / (values.length - 1)) * width : width / 2;
      const y = height - 4 - (v / maxVal) * (height - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={width} height={height} className="overflow-visible">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
};

export const DashboardPage: React.FC<DashboardPageProps> = ({
  clients,
  batches,
}) => {
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>("all");
  const [scheduleLogFilter, setScheduleLogFilter] = useState<
    "all" | "upcoming" | "past"
  >("all");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Live 15-second clock tick so the Daily Schedule Log updates the moment any scheduled email's time hits
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const analytics = useMemo(() => {
    const active = clients.filter((c) => !c.is_archived);
    const archivedList = clients.filter((c) => Boolean(c.is_archived));
    const emailList = active.filter((c) => (c.channel || "email") === "email");
    const liList = active.filter((c) => c.channel === "linkedin");

    const clientLogged = active.filter((c) => c.status === "Client Logged").length;
    const drafted = active.filter((c) => c.status === "Drafted").length;
    const scheduled = active.filter((c) => c.status === "Scheduled").length;
    const totalSent = active.filter((c) => SENT_STATUSES.has(c.status)).length;
    const followedUp = active.filter((c) => c.status === "Followed Up").length;
    const scheduledFollowups = active.filter(
      (c) => c.followup_status === "Scheduled"
    ).length;
    const totalReplied = active.filter((c) => REPLIED_STATUSES.has(c.status)).length;
    const accepted = active.filter((c) => c.status === "Accepted").length;
    const declined = active.filter((c) => c.status === "Declined").length;
    const withEmailCount = active.filter(hasValidEmail).length;

    const totalPipeline = active.reduce(
      (sum, c) =>
        c.status !== "Declined" && c.deal_value_usd ? sum + c.deal_value_usd : sum,
      0
    );
    const acceptedRevenue = active.reduce(
      (sum, c) =>
        c.status === "Accepted" && c.deal_value_usd ? sum + c.deal_value_usd : sum,
      0
    );

    const replyRate = totalSent > 0 ? Math.round((totalReplied / totalSent) * 100) : 0;
    const winRate = totalSent > 0 ? Math.round((accepted / totalSent) * 100) : 0;

    // Status distribution
    const statusCounts = CLIENT_STATUS_OPTIONS.map((st) => ({
      status: st,
      count: active.filter((c) => c.status === st).length,
    }));
    const maxStatusCount = Math.max(1, ...statusCounts.map((s) => s.count));

    // Overall pie slices
    const overallPieSlices: DonutSlice[] = [
      { label: "Client Logged", value: clientLogged, color: "#94A3B8" },
      { label: "Drafted", value: drafted, color: "#64748B" },
      { label: "Scheduled", value: scheduled, color: "#8B5CF6" },
      { label: "Sent / Active", value: Math.max(0, totalSent - accepted), color: "#2563EB" },
      { label: "Accepted", value: accepted, color: "#10B981" },
      { label: "Declined", value: declined, color: "#F43F5E" },
      { label: "Archived", value: archivedList.length, color: "#F59E0B" },
    ];

    // Demo app breakdown
    const demoApps = DEMO_APP_OPTIONS.map((app) => {
      const matched = active.filter((c) => c.demo_app_sent === app);
      const val = matched.reduce(
        (s, c) =>
          c.status !== "Declined" && c.deal_value_usd ? s + c.deal_value_usd : s,
        0
      );
      return { app, count: matched.length, value: val };
    });
    const maxDemoCount = Math.max(1, ...demoApps.map((d) => d.count));

    // Last 14 days activity (for line chart + bar chart)
    const today = new Date();
    const last14Dates: { iso: string; label: string }[] = [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(dt.getDate()).padStart(2, "0")}`;
      const label = dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      last14Dates.push({ iso, label });
    }

    const dailyActivity = last14Dates.map(({ iso, label }) => {
      const em = emailList.filter((c) => c.date_sent === iso).length;
      const li = liList.filter((c) => c.date_sent === iso).length;
      return { iso, label, email: em, linkedin: li, total: em + li };
    });
    const maxDaily = Math.max(1, ...dailyActivity.map((d) => d.total));

    // Batch-wise comprehensive stats (includes archived & declined per batch!)
    const batchStats = batches.map((batch) => {
      const allInBatch = clients.filter((c) => c.batch_id === batch.id);
      const activeInBatch = allInBatch.filter((c) => !c.is_archived);
      const linkedInInBatch = activeInBatch.filter(
        (c) => c.channel === "linkedin"
      ).length;
      const emailActiveInBatch = activeInBatch.filter(
        (c) => (c.channel || "email") === "email"
      );
      const archivedInBatch = allInBatch.filter((c) => Boolean(c.is_archived)).length;
      const loggedInBatch = emailActiveInBatch.filter(
        (c) => c.status === "Client Logged"
      ).length;
      const draftedInBatch = emailActiveInBatch.filter(
        (c) => c.status === "Drafted"
      ).length;
      const scheduledInBatch = emailActiveInBatch.filter(
        (c) => c.status === "Scheduled"
      ).length;
      const sentInBatch = emailActiveInBatch.filter((c) =>
        SENT_STATUSES.has(c.status)
      ).length;
      const acceptedInBatch = activeInBatch.filter(
        (c) => c.status === "Accepted"
      ).length;
      const declinedInBatch = emailActiveInBatch.filter(
        (c) => c.status === "Declined"
      ).length;
      const withEmailInBatch = emailActiveInBatch.filter(hasValidEmail).length;
      const missingEmailInBatch = emailActiveInBatch.length - withEmailInBatch;
      const emailCoveragePct =
        emailActiveInBatch.length > 0
          ? Math.round((withEmailInBatch / emailActiveInBatch.length) * 100)
          : 0;
      const pipelineInBatch = activeInBatch.reduce(
        (s, c) =>
          c.status !== "Declined" && c.deal_value_usd ? s + c.deal_value_usd : s,
        0
      );

      const sparkline = last14Dates.map(
        ({ iso }) => allInBatch.filter((c) => c.date_sent === iso).length
      );

      const pieSlices: DonutSlice[] = [
        { label: "Client Logged", value: loggedInBatch, color: "#94A3B8" },
        { label: "Drafted", value: draftedInBatch, color: "#64748B" },
        { label: "Scheduled", value: scheduledInBatch, color: "#8B5CF6" },
        { label: "Emails Sent", value: Math.max(0, sentInBatch - acceptedInBatch), color: "#2563EB" },
        { label: "Moved to LinkedIn", value: linkedInInBatch, color: "#0A66C2" },
        { label: "Accepted", value: acceptedInBatch, color: "#10B981" },
        { label: "Declined", value: declinedInBatch, color: "#F43F5E" },
        { label: "Archived", value: archivedInBatch, color: "#F59E0B" },
      ];

      return {
        id: batch.id,
        name: batch.name,
        total: allInBatch.length,
        logged: loggedInBatch,
        drafted: draftedInBatch,
        scheduled: scheduledInBatch,
        sent: sentInBatch,
        linkedIn: linkedInInBatch,
        accepted: acceptedInBatch,
        declined: declinedInBatch,
        archived: archivedInBatch,
        withEmail: withEmailInBatch,
        emailTotal: emailActiveInBatch.length,
        missingEmail: missingEmailInBatch,
        emailCoveragePct,
        pipeline: pipelineInBatch,
        sparkline,
        pieSlices,
      };
    });

    const maxBatchTotal = Math.max(1, ...batchStats.map((b) => b.total));

    // Action needed today
    const todayIso = getTodayIso();
    const overdueList = active
      .filter((c) => {
        const d = getDaysWithoutReply(c.date_sent, c.status);
        return d !== null && d >= 3;
      })
      .sort(
        (a, b) =>
          (getDaysWithoutReply(b.date_sent, b.status) ?? 0) -
          (getDaysWithoutReply(a.date_sent, a.status) ?? 0)
      );
    const scheduledToday = active.filter(
      (c) => c.status === "Scheduled" && c.scheduled_email_date === todayIso
    );

    return {
      totalAll: active.length,
      archivedCount: archivedList.length,
      emailCount: emailList.length,
      liCount: liList.length,
      emailSent: emailList.filter((c) => SENT_STATUSES.has(c.status)).length,
      liSent: liList.filter((c) => SENT_STATUSES.has(c.status)).length,
      emailReplied: emailList.filter((c) => REPLIED_STATUSES.has(c.status)).length,
      liReplied: liList.filter((c) => REPLIED_STATUSES.has(c.status)).length,
      emailAccepted: emailList.filter((c) => c.status === "Accepted").length,
      liAccepted: liList.filter((c) => c.status === "Accepted").length,
      clientLogged,
      drafted,
      scheduled,
      totalSent,
      followedUp,
      scheduledFollowups,
      totalReplied,
      accepted,
      declined,
      withEmailCount,
      totalPipeline,
      acceptedRevenue,
      replyRate,
      winRate,
      statusCounts,
      maxStatusCount,
      overallPieSlices,
      demoApps,
      maxDemoCount,
      dailyActivity,
      maxDaily,
      batchStats,
      maxBatchTotal,
      overdueList,
      scheduledToday,
    };
  }, [clients, batches]);

  const scheduleLog = useMemo(() => {
    const now = new Date(nowMs);
    const todayIso = getTodayIso();
    const tomorrowIso = getTomorrowIso();

    const byDate = new Map<string, { scheduled: number; sent: number }>();
    const bump = (iso: string, field: "scheduled" | "sent") => {
      if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const entry = byDate.get(iso) || { scheduled: 0, sent: 0 };
      entry[field] += 1;
      byDate.set(iso, entry);
    };

    // Always show Today even if 0 emails yet
    byDate.set(todayIso, { scheduled: 0, sent: 0 });

    const activeEmailClients = clients.filter(
      (c) =>
        !c.is_archived &&
        (c.channel || "email") === "email" &&
        c.status !== "Declined"
    );

    for (const c of activeEmailClients) {
      if (c.status === "Scheduled" && c.scheduled_email_date) {
        if (isScheduledTimeDue(c.scheduled_email_date, c.scheduled_email_time)) {
          bump(c.scheduled_email_date, "sent");
        } else {
          bump(c.scheduled_email_date, "scheduled");
        }
      } else if (SENT_STATUSES.has(c.status)) {
        const sendIso = c.date_sent || c.scheduled_email_date || "";
        if (sendIso) bump(sendIso, "sent");
      }

      // Also track scheduled follow-up emails on their scheduled date
      if (c.followup_status === "Scheduled" && c.followup_scheduled_date) {
        if (
          isScheduledTimeDue(
            c.followup_scheduled_date,
            c.followup_scheduled_time
          )
        ) {
          bump(c.followup_scheduled_date, "sent");
        } else {
          bump(c.followup_scheduled_date, "scheduled");
        }
      }
    }

    const rows = Array.from(byDate.entries())
      .map(([iso, counts]) => {
        const dt = new Date(`${iso}T12:00:00`);
        const dayName = dt.toLocaleDateString("en-US", { weekday: "long" });
        const dateLabel = dt.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        const total = counts.scheduled + counts.sent;
        return {
          iso,
          dateLabel,
          dayName,
          isToday: iso === todayIso,
          isTomorrow: iso === tomorrowIso,
          isFuture: iso > todayIso,
          scheduled: counts.scheduled,
          sent: counts.sent,
          total,
        };
      })
      .sort((a, b) => b.iso.localeCompare(a.iso));

    const activeDays = rows.filter((r) => r.total > 0);
    const totalEmailsAcrossDays = activeDays.reduce((s, r) => s + r.total, 0);
    const avgPerActiveDay =
      activeDays.length > 0
        ? Math.round((totalEmailsAcrossDays / activeDays.length) * 10) / 10
        : 0;

    const todayRow = rows.find((r) => r.isToday) || {
      iso: todayIso,
      scheduled: 0,
      sent: 0,
      total: 0,
    };
    const tomorrowRow = rows.find((r) => r.isTomorrow) || {
      iso: tomorrowIso,
      scheduled: 0,
      sent: 0,
      total: 0,
    };
    const totalQueuedUpcoming = rows.reduce((s, r) => s + r.scheduled, 0);
    const totalSentAllDays = rows.reduce((s, r) => s + r.sent, 0);
    const liveClockLabel = now.toLocaleString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });

    return {
      rows,
      activeDaysCount: activeDays.length,
      avgPerActiveDay,
      todayRow,
      tomorrowRow,
      totalQueuedUpcoming,
      totalSentAllDays,
      liveClockLabel,
      todayIso,
    };
  }, [clients, nowMs]);

  const visibleScheduleRows = useMemo(() => {
    if (scheduleLogFilter === "upcoming") {
      return scheduleLog.rows.filter((r) => r.iso >= scheduleLog.todayIso);
    }
    if (scheduleLogFilter === "past") {
      return scheduleLog.rows.filter((r) => r.iso <= scheduleLog.todayIso);
    }
    return scheduleLog.rows;
  }, [scheduleLog, scheduleLogFilter]);

  const visibleBatches =
    selectedBatchFilter === "all"
      ? analytics.batchStats
      : analytics.batchStats.filter((b) => String(b.id) === selectedBatchFilter);

  const channelPieSlices: DonutSlice[] = [
    { label: "Email", value: analytics.emailCount, color: "#2563EB" },
    { label: "LinkedIn", value: analytics.liCount, color: "#0A66C2" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Executive Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Collective Email + LinkedIn analytics, batch-wise status board, pie charts, line trends, and bar graphs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-700">
            <Mail className="h-3.5 w-3.5" /> {analytics.emailCount} Email
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 font-semibold text-[#0A66C2]">
            <Linkedin className="h-3.5 w-3.5" /> {analytics.liCount} LinkedIn
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800">
            <Archive className="h-3.5 w-3.5" /> {analytics.archivedCount} Archived
          </span>
        </div>
      </div>

      {/* Collective KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Clients</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {analytics.totalAll}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {analytics.clientLogged} logged · {analytics.drafted} drafted
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Sent</span>
            <Send className="h-4 w-4 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-blue-700">
            {analytics.totalSent}
          </p>
          <p className="mt-0.5 text-[11px] text-violet-600">
            {analytics.scheduled} scheduled
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Followed Up</span>
            <Repeat className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-amber-600">
            {analytics.followedUp}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {analytics.scheduledFollowups > 0 ? (
              <span className="font-medium text-violet-600">
                {analytics.scheduledFollowups} scheduled
              </span>
            ) : (
              "Follow-ups sent"
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">With Email</span>
            <MailCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {analytics.withEmailCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {analytics.totalAll > 0
              ? `${Math.round((analytics.withEmailCount / analytics.totalAll) * 100)}% coverage`
              : "0%"}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Replies</span>
            <TrendingUp className="h-4 w-4 text-cyan-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-cyan-700">
            {analytics.totalReplied}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {analytics.replyRate}% reply rate
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Declined</span>
            <Ban className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-rose-600">
            {analytics.declined}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-700">
            {analytics.archivedCount} archived
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Pipeline</span>
            <DollarSign className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {formatCurrency(analytics.totalPipeline)}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-emerald-600">
            {analytics.accepted} won · {formatCurrency(analytics.acceptedRevenue)}
          </p>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* DAILY EMAIL SCHEDULE & SEND LOG (LIVE CLOCK AUTO-UPDATING)          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-600 text-white shadow-sm">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Daily Schedule & Send Log
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  <Clock className="h-3 w-3" />
                  Live · {scheduleLog.liveClockLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Tracks scheduled vs. sent emails per day and updates automatically the moment each email&apos;s scheduled time hits.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-2xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200/70">
            {(
              [
                { id: "all", label: "All Days" },
                { id: "upcoming", label: "Today & Upcoming" },
                { id: "past", label: "Past & Today" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScheduleLogFilter(opt.id)}
                className={`rounded-xl px-3 py-1 text-xs font-semibold transition ${
                  scheduleLogFilter === opt.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Daily Consistency Summary Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-indigo-50/70 p-3.5 ring-1 ring-indigo-200/60">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
              Daily Average
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-indigo-950">
                {scheduleLog.avgPerActiveDay}
              </span>
              <span className="text-xs font-medium text-indigo-700">
                emails / day
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-indigo-600/80">
              Across {scheduleLog.activeDaysCount} active sending day
              {scheduleLog.activeDaysCount === 1 ? "" : "s"}
            </div>
          </div>

          <div className="rounded-2xl bg-emerald-50/70 p-3.5 ring-1 ring-emerald-200/60">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
              Today&apos;s Total
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-emerald-950">
                {scheduleLog.todayRow.total}
              </span>
              <span className="text-xs font-medium text-emerald-700">
                emails
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-700/90">
              {scheduleLog.todayRow.sent} sent · {scheduleLog.todayRow.scheduled}{" "}
              still scheduled
            </div>
          </div>

          <div className="rounded-2xl bg-violet-50/70 p-3.5 ring-1 ring-violet-200/60">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
              Tomorrow&apos;s Queue
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-violet-950">
                {scheduleLog.tomorrowRow.scheduled}
              </span>
              <span className="text-xs font-medium text-violet-700">
                scheduled
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-violet-700/80">
              {scheduleLog.tomorrowRow.total > 0
                ? `${scheduleLog.tomorrowRow.total} total planned`
                : "No emails queued for tomorrow yet"}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200/80">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              All Upcoming Queued
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-900">
                {scheduleLog.totalQueuedUpcoming}
              </span>
              <span className="text-xs font-medium text-slate-500">
                waiting
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {scheduleLog.totalSentAllDays} total sent logged
            </div>
          </div>
        </div>

        {/* Date-by-Date Schedule Log Table */}
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="min-w-full divide-y divide-slate-200/80 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Day</th>
                <th className="px-4 py-3 text-right">Scheduled (Queued)</th>
                <th className="px-4 py-3 text-right">Sent on Day</th>
                <th className="px-4 py-3 text-right">Total for Day</th>
                <th className="px-4 py-3">Progress & Daily Pace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {visibleScheduleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-xs text-slate-400"
                  >
                    No scheduled or sent emails in this date range yet.
                  </td>
                </tr>
              ) : (
                visibleScheduleRows.map((row) => {
                  const sentPct =
                    row.total > 0 ? Math.round((row.sent / row.total) * 100) : 0;
                  const schedPct =
                    row.total > 0
                      ? Math.round((row.scheduled / row.total) * 100)
                      : 0;
                  const vsAvg =
                    scheduleLog.avgPerActiveDay > 0
                      ? row.total >= scheduleLog.avgPerActiveDay
                        ? "on_pace"
                        : row.total > 0
                        ? "below_avg"
                        : "empty"
                      : "empty";

                  return (
                    <tr
                      key={row.iso}
                      className={`transition-colors ${
                        row.isToday
                          ? "bg-blue-50/45 hover:bg-blue-50/70"
                          : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{row.dateLabel}</span>
                          {row.isToday && (
                            <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                              Today
                            </span>
                          )}
                          {row.isTomorrow && (
                            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-700">
                              Tomorrow
                            </span>
                          )}
                          {row.isFuture && !row.isTomorrow && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              Upcoming
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                        {row.dayName}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span
                          className={`inline-flex min-w-[2.25rem] justify-center rounded-full px-2 py-0.5 font-semibold ${
                            row.scheduled > 0
                              ? "bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200"
                              : "text-slate-400"
                          }`}
                        >
                          {row.scheduled}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span
                          className={`inline-flex min-w-[2.25rem] justify-center rounded-full px-2 py-0.5 font-semibold ${
                            row.sent > 0
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                              : "text-slate-400"
                          }`}
                        >
                          {row.sent}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-slate-900">
                        {row.total}
                      </td>
                      <td className="min-w-[190px] px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                            {row.sent > 0 && (
                              <div
                                className="h-full bg-emerald-500 transition-all duration-500"
                                style={{ width: `${sentPct}%` }}
                                title={`${row.sent} sent`}
                              />
                            )}
                            {row.scheduled > 0 && (
                              <div
                                className="h-full bg-violet-400 transition-all duration-500"
                                style={{ width: `${schedPct}%` }}
                                title={`${row.scheduled} scheduled`}
                              />
                            )}
                          </div>
                          {vsAvg === "on_pace" ? (
                            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              On Pace
                            </span>
                          ) : vsAvg === "below_avg" ? (
                            <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                              Below Avg
                            </span>
                          ) : (
                            <span className="shrink-0 text-[10px] text-slate-400">
                              —
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* NEW: BATCH-WISE STATUS BOARD WITH PER-BATCH CHARTS                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Batch-Wise Status Board
              </h2>
              <p className="text-xs text-slate-500">
                Logged, Emails Inserted, Scheduled, Sent, Declined, Archived & individual charts per batch
              </p>
            </div>
          </div>

          {/* Batch Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedBatchFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedBatchFilter === "all"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              All Batches ({analytics.batchStats.length})
            </button>
            {analytics.batchStats.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBatchFilter(String(b.id))}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  selectedBatchFilter === String(b.id)
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {b.name} ({b.total})
              </button>
            ))}
          </div>
        </div>

        {/* Batch-Wise Comparison Stacked Bar Chart */}
        {analytics.batchStats.length > 0 && (
          <div className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Batch Comparison Bar Graph
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-400" /> Logged
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-violet-500" /> Scheduled
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-600" /> Sent
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#0A66C2]" /> LinkedIn
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500" /> Declined
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" /> Archived
                </span>
              </div>
            </div>
            <div className="space-y-2.5">
              {analytics.batchStats.map((b) => {
                const rowWidthPct =
                  b.total > 0
                    ? Math.max(8, Math.round((b.total / analytics.maxBatchTotal) * 100))
                    : 0;
                const seg = (n: number) =>
                  b.total > 0 ? `${(n / b.total) * 100}%` : "0%";
                return (
                  <div
                    key={b.id}
                    className="grid grid-cols-12 items-center gap-3 text-xs"
                  >
                    <div className="col-span-3 truncate font-semibold text-slate-800 sm:col-span-2">
                      {b.name}
                    </div>
                    <div className="col-span-7 sm:col-span-8">
                      <div
                        className="flex h-3.5 overflow-hidden rounded-full bg-slate-200/70"
                        style={{ width: `${rowWidthPct}%` }}
                      >
                        <div
                          className="bg-slate-400"
                          style={{ width: seg(b.logged + b.drafted) }}
                          title={`Logged/Drafted: ${b.logged + b.drafted}`}
                        />
                        <div
                          className="bg-violet-500"
                          style={{ width: seg(b.scheduled) }}
                          title={`Scheduled: ${b.scheduled}`}
                        />
                        <div
                          className="bg-blue-600"
                          style={{ width: seg(b.sent) }}
                          title={`Sent: ${b.sent}`}
                        />
                        <div
                          className="bg-[#0A66C2]"
                          style={{ width: seg(b.linkedIn) }}
                          title={`Moved to LinkedIn: ${b.linkedIn}`}
                        />
                        <div
                          className="bg-rose-500"
                          style={{ width: seg(b.declined) }}
                          title={`Declined: ${b.declined}`}
                        />
                        <div
                          className="bg-amber-500"
                          style={{ width: seg(b.archived) }}
                          title={`Archived: ${b.archived}`}
                        />
                      </div>
                    </div>
                    <div className="col-span-2 text-right font-semibold text-slate-600">
                      {b.total} total
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Per-Batch Cards with Individual Pie Chart, Email Coverage Bar & Sparkline */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {visibleBatches.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 transition hover:border-slate-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {b.name}
                    </h3>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {b.total} clients
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Emails in details:{" "}
                    <strong className="text-slate-900">
                      {b.withEmail} / {b.emailTotal}
                    </strong>{" "}
                    ({b.emailCoveragePct}%)
                    {b.linkedIn > 0 && (
                      <span className="ml-1.5 font-medium text-[#0A66C2]">
                        · {b.linkedIn} moved to LinkedIn
                      </span>
                    )}
                    {b.missingEmail > 0 && (
                      <span className="ml-1.5 text-amber-700">
                        · {b.missingEmail} missing email
                      </span>
                    )}
                  </p>
                </div>

                <div className="text-right">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    14d Trend
                  </span>
                  <MiniSparkline values={b.sparkline} />
                </div>
              </div>

              {/* Email Coverage Progress Bar */}
              <div className="mt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{ width: `${b.emailCoveragePct}%` }}
                  />
                </div>
              </div>

              {/* Batch Mini Pie Chart + Metrics Grid */}
              <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                <SvgDonutChart
                  slices={b.pieSlices}
                  size={120}
                  strokeWidth={18}
                  centerValue={b.total}
                  centerLabel="Clients"
                />

                <div className="grid w-full flex-1 grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <span className="block text-[10px] font-medium text-slate-500">
                      Clients Logged
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-slate-900">
                      {b.logged}
                    </span>
                  </div>
                  <div className="rounded-xl bg-blue-50/70 p-2.5">
                    <span className="block text-[10px] font-medium text-blue-700">
                      Emails Sent
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-blue-800">
                      {b.sent}
                    </span>
                  </div>
                  <div className="rounded-xl bg-violet-50/70 p-2.5">
                    <span className="block text-[10px] font-medium text-violet-700">
                      Scheduled
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-violet-800">
                      {b.scheduled}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-100/80 p-2.5">
                    <span className="block text-[10px] font-medium text-slate-600">
                      Drafted
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-slate-800">
                      {b.drafted}
                    </span>
                  </div>
                  <div className="rounded-xl bg-rose-50/70 p-2.5">
                    <span className="block text-[10px] font-medium text-rose-700">
                      Declined
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-rose-700">
                      {b.declined}
                    </span>
                  </div>
                  <div className="rounded-xl bg-amber-50/80 p-2.5">
                    <span className="block text-[10px] font-medium text-amber-800">
                      Archived
                    </span>
                    <span className="mt-0.5 block text-base font-bold text-amber-800">
                      {b.archived}
                    </span>
                  </div>
                  <div className="col-span-2 rounded-xl bg-sky-50/90 p-2.5 sm:col-span-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0A66C2]">
                        <Linkedin className="h-3.5 w-3.5" />
                        Moved to LinkedIn Outreach
                      </span>
                      <span className="text-base font-bold text-[#0A66C2]">
                        {b.linkedIn}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* OVERALL CHARTS: LINE CHART + PIE/DONUT CHARTS + BAR GRAPHS          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Smooth Line / Area Chart: 14-Day Outreach Trend */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                14-Day Outreach Trend (Line Chart)
              </h2>
              <p className="text-xs text-slate-400">
                Daily logged & sent momentum across Email and LinkedIn
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </div>
          <SvgLineChart points={analytics.dailyActivity} />
        </div>

        {/* Pie / Donut Chart: Overall Status Mix */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Overall Status Pie Chart
              </h2>
              <p className="text-xs text-slate-400">
                Share across all statuses & archived
              </p>
            </div>
            <PieChartIcon className="h-4 w-4 text-slate-400" />
          </div>

          <div className="my-2 flex items-center justify-center">
            <SvgDonutChart
              slices={analytics.overallPieSlices}
              size={156}
              strokeWidth={24}
              centerValue={clients.length}
              centerLabel="All-Time"
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
            {analytics.overallPieSlices.map((s) => (
              <div key={s.label} className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 truncate text-slate-600">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  {s.label}
                </span>
                <strong className="text-slate-900">{s.value}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Pipeline Stage Bar Graph + Channel Donut Pie */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Pipeline Stage Distribution (Bar Graph)
              </h2>
              <p className="text-xs text-slate-400">
                Active Email + LinkedIn clients by current status
              </p>
            </div>
            <BarChart3 className="h-4 w-4 text-slate-400" />
          </div>

          <div className="space-y-2.5">
            {analytics.statusCounts.map(({ status, count }) => {
              const widthPct = Math.round((count / analytics.maxStatusCount) * 100);
              return (
                <div
                  key={status}
                  className="grid grid-cols-12 items-center gap-3 text-xs"
                >
                  <div className="col-span-4 truncate font-medium text-slate-600 sm:col-span-3">
                    {status}
                  </div>
                  <div className="col-span-6 h-3 overflow-hidden rounded-full bg-slate-100 sm:col-span-7">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${STATUS_BAR_COLORS[status]}`}
                      style={{ width: `${count > 0 ? Math.max(4, widthPct) : 0}%` }}
                    />
                  </div>
                  <div className="col-span-2 text-right font-semibold text-slate-800">
                    {count}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Channel Split Pie Chart */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Email vs LinkedIn (Pie Chart)
            </h2>
            <p className="text-xs text-slate-400">
              Channel share & conversion comparison
            </p>
          </div>

          <div className="my-4 flex items-center justify-center">
            <SvgDonutChart
              slices={channelPieSlices}
              size={140}
              strokeWidth={22}
              centerValue={analytics.totalAll}
              centerLabel="Active"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl bg-blue-50/70 p-3">
              <div className="flex items-center gap-1.5 font-semibold text-blue-800">
                <Mail className="h-3.5 w-3.5" /> Email
              </div>
              <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Total</span>
                  <strong className="text-slate-900">{analytics.emailCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Sent</span>
                  <strong className="text-slate-900">{analytics.emailSent}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Accepted</span>
                  <strong className="text-emerald-700">
                    {analytics.emailAccepted}
                  </strong>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-sky-50/70 p-3">
              <div className="flex items-center gap-1.5 font-semibold text-[#0A66C2]">
                <Linkedin className="h-3.5 w-3.5" /> LinkedIn
              </div>
              <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Total</span>
                  <strong className="text-slate-900">{analytics.liCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Sent</span>
                  <strong className="text-slate-900">{analytics.liSent}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Accepted</span>
                  <strong className="text-emerald-700">{analytics.liAccepted}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row 3: 14-Day Column Bar Graph + Demo App Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Daily Outreach Columns (Bar Graph)
              </h2>
              <p className="text-xs text-slate-400">
                Stacked Email & LinkedIn volume over the last 14 days
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-blue-600" /> Email
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" /> LinkedIn
              </span>
            </div>
          </div>

          <div className="flex h-44 items-end gap-1.5 pt-4">
            {analytics.dailyActivity.map((day) => {
              const total = day.total;
              const totalH = Math.round((total / analytics.maxDaily) * 100);
              const emailH = total > 0 ? Math.round((day.email / total) * 100) : 0;
              return (
                <div
                  key={day.iso}
                  className="group flex flex-1 flex-col items-center gap-1.5"
                  title={`${day.label}: ${day.email} Email, ${day.linkedin} LinkedIn`}
                >
                  <span className="text-[10px] font-semibold text-slate-400 opacity-0 transition group-hover:opacity-100">
                    {total}
                  </span>
                  <div className="flex h-32 w-full items-end justify-center">
                    <div
                      className="flex w-full max-w-[24px] flex-col justify-end overflow-hidden rounded-t-lg bg-slate-100 transition-all duration-300"
                      style={{ height: `${total > 0 ? Math.max(10, totalH) : 4}%` }}
                    >
                      {total > 0 && (
                        <>
                          <div
                            className="w-full bg-sky-400"
                            style={{ height: `${100 - emailH}%` }}
                          />
                          <div
                            className="w-full bg-blue-600"
                            style={{ height: `${emailH}%` }}
                          />
                        </>
                      )}
                    </div>
                  </div>
                  <span className="truncate text-[9px] text-slate-400">
                    {day.label.split(" ")[1]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Demo App Breakdown (Bar Graph)
            </h2>
            <p className="text-xs text-slate-400">
              Volume and active pipeline value per demo app
            </p>
          </div>
          <div className="space-y-3.5">
            {analytics.demoApps.map((item) => {
              const pct = Math.round((item.count / analytics.maxDemoCount) * 100);
              return (
                <div key={item.app} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{item.app}</span>
                    <span className="text-slate-500">
                      <strong className="text-slate-900">{item.count}</strong> clients
                      {item.value > 0 ? ` · ${formatCurrency(item.value)}` : ""}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                      style={{ width: `${item.count > 0 ? Math.max(5, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Action Needed Today */}
      {(analytics.overdueList.length > 0 || analytics.scheduledToday.length > 0) && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {analytics.overdueList.length > 0 && (
            <div className="rounded-3xl border border-amber-200/80 bg-white p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                Overdue Follow-Ups ({analytics.overdueList.length})
              </div>
              <div className="divide-y divide-slate-100">
                {analytics.overdueList.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {c.company_name}
                      </span>{" "}
                      <span className="text-slate-400">
                        ({c.channel === "linkedin" ? "LinkedIn" : "Email"})
                      </span>
                    </div>
                    <span className="font-semibold text-amber-700">
                      {getDaysWithoutReply(c.date_sent, c.status)}d no reply
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analytics.scheduledToday.length > 0 && (
            <div className="rounded-3xl border border-blue-200/80 bg-white p-5 shadow-card">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-blue-900">
                <CalendarClock className="h-4 w-4 text-blue-500" />
                Scheduled for Today ({analytics.scheduledToday.length})
              </div>
              <div className="divide-y divide-slate-100">
                {analytics.scheduledToday.slice(0, 6).map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="font-semibold text-slate-800">
                      {c.company_name}
                    </span>
                    <span className="font-medium text-blue-700">
                      {formatShortDate(c.scheduled_email_date!)}
                      {c.scheduled_email_time
                        ? ` · ${formatTime12h(c.scheduled_email_time)}`
                        : ""}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
