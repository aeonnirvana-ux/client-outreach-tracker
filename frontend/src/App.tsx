import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  BarChart3,
  Building2,
  CheckCircle2,
  FileText,
  FolderLock,
  Layers,
  LayoutList,
  Linkedin,
  Mail,
  PlusCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { BatchRecord, ClientRecord } from "./types";
import {
  AuthStatus,
  createBatch,
  fetchAuthStatus,
  emailVerifications,
  VerificationMap,
  fetchBatches,
  fetchClients,
  updateClient,
} from "./api";
import { isScheduledTimeDue } from "./utils";
import { LogClientPage } from "./components/LogClientPage";
import { MasterTablePage } from "./components/MasterTablePage";
import { BatchesPage } from "./components/BatchesPage";
import { CreateEmailPage } from "./components/CreateEmailPage";
import { LinkedInPage } from "./components/LinkedInPage";
import { DashboardPage } from "./components/DashboardPage";
import { VaultPage } from "./components/VaultPage";
import { ArchivePage } from "./components/ArchivePage";
import { CompanyProfilePage } from "./components/CompanyProfilePage";
import { PdfStudioPage } from "./components/PdfStudioPage";
import { CreateBatchModal } from "./components/CreateBatchModal";
import { LoginScreen } from "./components/LoginScreen";
import { SecurityBackupModal } from "./components/SecurityBackupModal";
import { VerificationContext } from "./components/EmailAddress";
import { VerifiedEmailsPage } from "./components/VerifiedEmailsPage";

type ActivePage =
  | "verified"
  | "log"
  | "table"
  | "batches"
  | "email"
  | "linkedin"
  | "dashboard"
  | "vault"
  | "archive"
  | "profile"
  | "pdf_studio";

interface ToastState {
  message: string;
  type: "success" | "error";
}

const SELECTED_BATCH_STORAGE_KEY = "outreach_tracker_selected_batch_id";

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<ActivePage>("table");
  const labelsVersion = useRef(0);
  const [labels, setLabels] = useState<VerificationMap>({});
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(() => {
    try {
      const saved = window.localStorage.getItem(SELECTED_BATCH_STORAGE_KEY);
      return saved ? Number(saved) : null;
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [splashStage, setSplashStage] = useState<"visible" | "fading" | "done">("visible");
  const [showCreateBatchModal, setShowCreateBatchModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback(
    (message: string, type: "success" | "error" = "success") => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleSelectBatch = useCallback((batchId: number) => {
    setSelectedBatchId(batchId);
    try {
      window.localStorage.setItem(SELECTED_BATCH_STORAGE_KEY, String(batchId));
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [clientsData, batchesData] = await Promise.all([
        fetchClients(),
        fetchBatches(),
      ]);
      setClients(clientsData);
      setBatches(batchesData);
      if (batchesData.length > 0) {
        setSelectedBatchId((prev) => {
          if (prev && batchesData.some((b) => b.id === prev)) return prev;
          const fallbackId = batchesData[0].id;
          try {
            window.localStorage.setItem(
              SELECTED_BATCH_STORAGE_KEY,
              String(fallbackId)
            );
          } catch {
            // ignore
          }
          return fallbackId;
        });
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not load tracker data.",
        "error"
      );
    } finally {
      setIsLoading(false);
    }
  }, [notify]);

  const refreshBatchesAndClients = useCallback(async () => {
    try {
      const [clientsData, batchesData] = await Promise.all([
        fetchClients(),
        fetchBatches(),
      ]);
      setClients(clientsData);
      setBatches(batchesData);
    } catch {
      // ignore background refresh error
    }
  }, []);

  const checkAuth = useCallback(async () => {
    setAuthChecking(true);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthStatus({
        needs_setup: false,
        authenticated: false,
        email: "aeonnirvana@gmail.com",
        db_engine: "PostgreSQL",
        storage_engine: "Cloud Storage (S3)",
      });
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // Smooth AEON studio splash screen on every app launch (~1.6s display + 450ms fade)
  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setSplashStage((prev) => (prev === "visible" ? "fading" : prev));
    }, 1600);
    const doneTimer = window.setTimeout(() => {
      setSplashStage("done");
    }, 2050);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  useEffect(() => {
    const onAuthRequired = () => {
      setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
    };
    window.addEventListener("outreach-auth-required", onAuthRequired);
    return () => window.removeEventListener("outreach-auth-required", onAuthRequired);
  }, []);

  useEffect(() => {
    if (authStatus?.authenticated) {
      loadAll();
    }
  }, [authStatus?.authenticated, loadAll]);

  useEffect(() => {
    if (!authStatus?.authenticated) {
      setLabels({});
      return;
    }
    const version = ++labelsVersion.current;
    emailVerifications().then(data => {
      if (version === labelsVersion.current) setLabels(data);
    }).catch(() => {
      if (version === labelsVersion.current) notify("Could not load email shields. Refresh to retry.", "error");
    });
    return () => { labelsVersion.current++; };
  }, [authStatus?.authenticated, notify]);

  // Live check every 30s: auto-promote due Scheduled initial emails AND Scheduled follow-ups to Sent
  useEffect(() => {
    const checkDue = async () => {
      const dueInitial = clients.filter(
        (c) =>
          c.status === "Scheduled" &&
          c.scheduled_email_date &&
          isScheduledTimeDue(c.scheduled_email_date, c.scheduled_email_time)
      );
      for (const client of dueInitial) {
        try {
          const updated = await updateClient(client.id, {
            status: "Sent",
            date_sent: client.scheduled_email_date!,
          });
          setClients((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          notify(`${updated.company_name} scheduled email time hit → Sent`, "success");
        } catch {
          // ignore transient error
        }
      }

      const dueFollowups = clients.filter(
        (c) =>
          c.followup_status === "Scheduled" &&
          c.followup_scheduled_date &&
          isScheduledTimeDue(
            c.followup_scheduled_date,
            c.followup_scheduled_time
          )
      );
      for (const client of dueFollowups) {
        try {
          const terminal = new Set([
            "Replied",
            "Demo Booked",
            "Proposal Sent",
            "Accepted",
            "Declined",
          ]);
          const updated = await updateClient(client.id, {
            followup_status: "Sent",
            ...(!terminal.has(client.status)
              ? {
                  status: "Followed Up",
                  date_sent: client.followup_scheduled_date!,
                }
              : {}),
          });
          setClients((prev) =>
            prev.map((item) => (item.id === updated.id ? updated : item))
          );
          notify(
            `${updated.company_name} scheduled follow-up sent → Followed Up`,
            "success"
          );
        } catch {
          // ignore transient error
        }
      }
    };

    const timer = window.setInterval(checkDue, 30000);
    return () => window.clearInterval(timer);
  }, [clients, notify]);

  const emailCount = useMemo(
    () =>
      clients.filter((c) => !c.is_archived && (c.channel || "email") === "email")
        .length,
    [clients]
  );
  const linkedInCount = useMemo(
    () => clients.filter((c) => !c.is_archived && c.channel === "linkedin").length,
    [clients]
  );
  const archivedCount = useMemo(
    () => clients.filter((c) => Boolean(c.is_archived)).length,
    [clients]
  );

  const handleCreateBatch = async (name: string) => {
    try {
      const created = await createBatch(name);
      setBatches((prev) => [...prev, created]);
      handleSelectBatch(created.id);
      notify(`Created "${created.name}"`, "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to create batch.",
        "error"
      );
      throw err;
    }
  };

  const handleClientCreated = (created: ClientRecord) => {
    setClients((prev) => [created, ...prev]);
    refreshBatchesAndClients();
  };

  const handleClientUpdated = (updated: ClientRecord) => {
    setClients((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    refreshBatchesAndClients();
  };

  const handleClientsUpdatedMany = (updatedList: ClientRecord[]) => {
    const byId = new Map(updatedList.map((u) => [u.id, u]));
    setClients((prev) => prev.map((item) => byId.get(item.id) ?? item));
    refreshBatchesAndClients();
  };

  const handleClientDeleted = (id: number) => {
    setClients((prev) => prev.filter((item) => item.id !== id));
    refreshBatchesAndClients();
  };

  const handleClientsDeletedMany = (ids: number[]) => {
    const idSet = new Set(ids);
    setClients((prev) => prev.filter((item) => !idSet.has(item.id)));
    refreshBatchesAndClients();
  };

  const navItems: {
    id: ActivePage;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }[] = [
    { id: "log", label: "Log Client", icon: <PlusCircle className="h-3.5 w-3.5" /> },
    {
      id: "table",
      label: "Master Table",
      icon: <LayoutList className="h-3.5 w-3.5" />,
      badge: emailCount,
    },
    {
      id: "batches",
      label: "Batches",
      icon: <Layers className="h-3.5 w-3.5" />,
      badge: batches.length,
    },
    { id: "verified", label: "Verified Emails", icon: <ShieldCheck className="h-3.5 w-3.5" /> },
    { id: "email", label: "Create Email", icon: <Mail className="h-3.5 w-3.5" /> },
    {
      id: "linkedin",
      label: "LinkedIn",
      icon: <Linkedin className="h-3.5 w-3.5" />,
      badge: linkedInCount,
    },
    {
      id: "dashboard",
      label: "Dashboard",
      icon: <BarChart3 className="h-3.5 w-3.5" />,
    },
    {
      id: "vault",
      label: "Vault",
      icon: <FolderLock className="h-3.5 w-3.5" />,
    },
    {
      id: "archive",
      label: "Archive",
      icon: <Archive className="h-3.5 w-3.5" />,
      badge: archivedCount,
    },
    {
      id: "pdf_studio",
      label: "PDF Studio",
      icon: <FileText className="h-3.5 w-3.5" />,
    },
    {
      id: "profile",
      label: "Company Profile",
      icon: <Building2 className="h-3.5 w-3.5" />,
    },
  ];

  const splashOverlay =
    splashStage !== "done" ? (
      <div
        onClick={() => setSplashStage("done")}
        className={`fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center transition-opacity duration-500 ${
          splashStage === "fading" && !authChecking
            ? "pointer-events-none opacity-0"
            : "opacity-100"
        }`}
        style={{
          background:
            "radial-gradient(circle at 50% 42%, #F4F5F7 0%, #E7E9ED 65%, #DCE0E6 100%)",
        }}
      >
        <div className="aeon-splash-enter flex flex-col items-center px-6">
          <div className="overflow-hidden rounded-3xl shadow-[0_24px_70px_rgba(15,23,42,0.12)] ring-1 ring-white/80">
            <img
              src="/aeon-splash.png"
              alt="AEON NIRVANA"
              className="w-[min(86vw,560px)] h-auto object-cover"
            />
          </div>
          <div className="mt-5 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-slate-500 uppercase">
            <span>AEON NIRVANA™</span>
            <span className="text-slate-300">·</span>
            <span className="font-medium tracking-normal normal-case text-slate-400">
              Outreach &amp; Deal Tracker
            </span>
          </div>
        </div>
      </div>
    ) : null;

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7]">
        {splashOverlay}
      </div>
    );
  }

  if (!authStatus?.authenticated) {
    return (
      <>
        {splashOverlay}
        <LoginScreen
          needsSetup={Boolean(authStatus?.needs_setup)}
          email={authStatus?.email || "aeonnirvana@gmail.com"}
          dbEngine={authStatus?.db_engine || "PostgreSQL"}
          storageEngine={authStatus?.storage_engine || "Cloud Storage (S3)"}
          onAuthenticated={() => {
            checkAuth();
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-slate-900">
      {splashOverlay}
      {/* Apple-minimal Glassmorphic Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="relative inline-flex shrink-0 items-start">
              <img
                src="/aeon-logo.png"
                alt="AEON"
                className="h-7 w-auto object-contain"
              />
              <span className="-ml-0.5 mt-0.5 text-[8px] font-bold tracking-tight text-blue-900">
                ™
              </span>
            </div>
            <div className="hidden h-6 w-px bg-slate-200 sm:block" />
            <div>
              <span className="block text-sm font-semibold tracking-tight text-slate-900">
                Outreach & Deal Tracker
              </span>
              <span className="hidden text-[11px] text-slate-400 sm:block">
                AEON NIRVANA™ · {authStatus.db_engine}
              </span>
            </div>
          </div>

          <div className="flex max-w-full items-center gap-2">
            {/* Page navigation (horizontally scrollable on small screens) */}
            <nav
              aria-label="Primary pages"
              className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200/70"
            >
              {navItems.map((tab) => {
                const isActive = activePage === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivePage(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-xs font-medium transition-all ${
                      isActive
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span className="rounded-full bg-slate-200/80 px-1.5 text-[10px] font-semibold text-slate-600">
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => setShowSecurityModal(true)}
              title="Security, Storage & Backups"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 transition hover:bg-emerald-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Security & Backups</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <VerificationContext.Provider value={labels}>
      <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        {activePage === "log" ? (
          <LogClientPage
            batches={batches}
            selectedBatchId={selectedBatchId}
            onSelectBatch={handleSelectBatch}
            onOpenCreateBatch={() => setShowCreateBatchModal(true)}
            onClientCreated={handleClientCreated}
            onGoToTable={() => setActivePage("table")}
            onNotify={notify}
          />
        ) : activePage === "table" ? (
          <MasterTablePage
            clients={clients}
            batches={batches}
            isLoading={isLoading}
            onClientUpdated={handleClientUpdated}
            onClientsUpdatedMany={handleClientsUpdatedMany}
            onClientDeleted={handleClientDeleted}
            onClientsDeletedMany={handleClientsDeletedMany}
            onOpenCreateBatch={() => setShowCreateBatchModal(true)}
            onGoToLog={() => setActivePage("log")}
            onNotify={notify}
          />
        ) : activePage === "batches" ? (
          <BatchesPage
            batches={batches}
            clients={clients}
            onClientUpdated={handleClientUpdated}
            onClientsUpdatedMany={handleClientsUpdatedMany}
            onClientDeleted={handleClientDeleted}
            onClientsDeletedMany={handleClientsDeletedMany}
            onBatchesChanged={refreshBatchesAndClients}
            onOpenCreateBatch={() => setShowCreateBatchModal(true)}
            onLogIntoBatch={(batchId) => {
              handleSelectBatch(batchId);
              setActivePage("log");
            }}
            onNotify={notify}
          />
        ) : activePage === "email" ? (
          <CreateEmailPage
            clients={clients}
            batches={batches}
            onClientUpdated={handleClientUpdated}
            onClientDeleted={handleClientDeleted}
            onNotify={notify}
          />
        ) : activePage === "verified" ? (
          <VerifiedEmailsPage onChange={data => {
            labelsVersion.current++;
            setLabels(data);
          }} onNotify={notify} />
        ) : activePage === "linkedin" ? (
          <LinkedInPage
            clients={clients}
            batches={batches}
            onClientUpdated={handleClientUpdated}
            onClientDeleted={handleClientDeleted}
            onGoToLog={() => setActivePage("log")}
            onNotify={notify}
          />
        ) : activePage === "dashboard" ? (
          <DashboardPage clients={clients} batches={batches} />
        ) : activePage === "vault" ? (
          <VaultPage onNotify={notify} />
        ) : activePage === "archive" ? (
          <ArchivePage
            clients={clients}
            batches={batches}
            onClientUpdated={handleClientUpdated}
            onClientDeleted={handleClientDeleted}
            onNotify={notify}
          />
        ) : activePage === "pdf_studio" ? (
          <PdfStudioPage
            clients={clients}
            onClientUpdated={handleClientUpdated}
            onNotify={notify}
          />
        ) : (
          <CompanyProfilePage onNotify={notify} />
        )}
      </main>
      </VerificationContext.Provider>

      {/* Reusable Create Batch Modal */}
      <CreateBatchModal
        isOpen={showCreateBatchModal}
        existingBatches={batches}
        onClose={() => setShowCreateBatchModal(false)}
        onCreate={handleCreateBatch}
      />

      {/* Security & Backups Modal */}
      <SecurityBackupModal
        isOpen={showSecurityModal}
        onClose={() => setShowSecurityModal(false)}
        onLoggedOut={() => {
          setClients([]);
          setBatches([]);
          checkAuth();
        }}
        onNotify={notify}
      />

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-medium shadow-soft ring-1 ${
              toast.type === "error"
                ? "bg-rose-50 text-rose-800 ring-rose-200"
                : "bg-slate-900 text-white ring-slate-800"
            }`}
          >
            {toast.type === "error" ? (
              <XCircle className="h-4 w-4 text-rose-500" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
