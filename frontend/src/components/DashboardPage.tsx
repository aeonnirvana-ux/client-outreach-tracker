import React, { useMemo } from "react";
import {
  AlertCircle,
  Ban,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  DollarSign,
  Linkedin,
  Mail,
  Send,
  TrendingUp,
  Users,
} from "lucide-react";
import {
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
} from "../utils";

interface DashboardPageProps {
  clients: ClientRecord[];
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

export const DashboardPage: React.FC<DashboardPageProps> = ({ clients }) => {
  const analytics = useMemo(() => {
    const active = clients.filter((c) => !c.is_archived);
    const emailList = active.filter((c) => (c.channel || "email") === "email");
    const liList = active.filter((c) => c.channel === "linkedin");

    const clientLogged = active.filter((c) => c.status === "Client Logged").length;
    const drafted = active.filter((c) => c.status === "Drafted").length;
    const scheduled = active.filter((c) => c.status === "Scheduled").length;
    const totalSent = active.filter((c) => SENT_STATUSES.has(c.status)).length;
    const totalReplied = active.filter((c) => REPLIED_STATUSES.has(c.status)).length;
    const accepted = active.filter((c) => c.status === "Accepted").length;
    const declined = active.filter((c) => c.status === "Declined").length;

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

    // Demo app breakdown
    const demoApps = DEMO_APP_OPTIONS.map((app) => {
      const matched = active.filter((c) => c.demo_app_sent === app);
      const val = matched.reduce(
        (s, c) => (c.status !== "Declined" && c.deal_value_usd ? s + c.deal_value_usd : s),
        0
      );
      return { app, count: matched.length, value: val };
    });
    const maxDemoCount = Math.max(1, ...demoApps.map((d) => d.count));

    // Last 14 days activity
    const today = new Date();
    const dailyActivity: { iso: string; label: string; email: number; linkedin: number }[] =
      [];
    for (let i = 13; i >= 0; i--) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(dt.getDate()).padStart(2, "0")}`;
      const label = dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      dailyActivity.push({
        iso,
        label,
        email: emailList.filter((c) => c.date_sent === iso).length,
        linkedin: liList.filter((c) => c.date_sent === iso).length,
      });
    }
    const maxDaily = Math.max(
      1,
      ...dailyActivity.map((d) => d.email + d.linkedin)
    );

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
      totalReplied,
      accepted,
      declined,
      totalPipeline,
      acceptedRevenue,
      replyRate,
      winRate,
      statusCounts,
      maxStatusCount,
      demoApps,
      maxDemoCount,
      dailyActivity,
      maxDaily,
      overdueList,
      scheduledToday,
    };
  }, [clients]);

  const emailPct =
    analytics.totalAll > 0
      ? Math.round((analytics.emailCount / analytics.totalAll) * 100)
      : 100;
  const liPct = analytics.totalAll > 0 ? 100 - emailPct : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Executive Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Unified view of all Email + LinkedIn outreach, conversions, pipeline value, and daily momentum.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 font-semibold text-blue-700">
            <Mail className="h-3.5 w-3.5" /> {analytics.emailCount} Email
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-1 font-semibold text-[#0A66C2]">
            <Linkedin className="h-3.5 w-3.5" /> {analytics.liCount} LinkedIn
          </span>
        </div>
      </div>

      {/* Collective KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Clients</span>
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
            <span className="text-xs font-medium text-slate-500">Accepted</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-emerald-700">
            {analytics.accepted}
          </p>
          <p className="mt-0.5 text-[11px] text-emerald-600">
            {analytics.winRate}% win rate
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
          <p className="mt-0.5 text-[11px] text-slate-400">
            Counted in total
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
          {analytics.acceptedRevenue > 0 && (
            <p className="mt-0.5 text-[11px] font-semibold text-emerald-600">
              {formatCurrency(analytics.acceptedRevenue)} won
            </p>
          )}
        </div>
      </div>

      {/* Charts Row 1: Pipeline Funnel + Channel Split */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Outreach Funnel Bar Chart */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Pipeline Stage Distribution
              </h2>
              <p className="text-xs text-slate-400">
                All Email + LinkedIn clients by current status
              </p>
            </div>
            <BarChart3 className="h-4 w-4 text-slate-400" />
          </div>

          <div className="space-y-2.5">
            {analytics.statusCounts.map(({ status, count }) => {
              const widthPct = Math.round((count / analytics.maxStatusCount) * 100);
              return (
                <div key={status} className="grid grid-cols-12 items-center gap-3 text-xs">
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

        {/* Channel Split: Email vs LinkedIn */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Email vs LinkedIn Split
            </h2>
            <p className="text-xs text-slate-400">
              Channel share & conversion comparison
            </p>
          </div>

          {/* Visual Split Bar */}
          <div className="my-5">
            <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="bg-blue-600 transition-all duration-500"
                style={{ width: `${emailPct}%` }}
                title={`Email: ${emailPct}%`}
              />
              <div
                className="bg-[#0A66C2] transition-all duration-500"
                style={{ width: `${liPct}%` }}
                title={`LinkedIn: ${liPct}%`}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs font-medium">
              <span className="text-blue-700">Email · {emailPct}%</span>
              <span className="text-[#0A66C2]">LinkedIn · {liPct}%</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl bg-blue-50/70 p-3.5">
              <div className="flex items-center gap-1.5 font-semibold text-blue-800">
                <Mail className="h-3.5 w-3.5" /> Email
              </div>
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Total</span>
                  <strong className="text-slate-900">{analytics.emailCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Sent</span>
                  <strong className="text-slate-900">{analytics.emailSent}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Replied</span>
                  <strong className="text-slate-900">{analytics.emailReplied}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Accepted</span>
                  <strong className="text-emerald-700">{analytics.emailAccepted}</strong>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-sky-50/70 p-3.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#0A66C2]">
                <Linkedin className="h-3.5 w-3.5" /> LinkedIn
              </div>
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="flex justify-between">
                  <span>Total</span>
                  <strong className="text-slate-900">{analytics.liCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Sent</span>
                  <strong className="text-slate-900">{analytics.liSent}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Replied</span>
                  <strong className="text-slate-900">{analytics.liReplied}</strong>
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

      {/* Charts Row 2: 14-Day Activity + Demo App Performance */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 14-Day Activity Bar Chart */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                14-Day Outreach Volume
              </h2>
              <p className="text-xs text-slate-400">
                Daily prospects logged across Email & LinkedIn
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
              const total = day.email + day.linkedin;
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

        {/* Demo App Breakdown */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-card">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Demo App Breakdown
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
