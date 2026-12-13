import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, LayoutList, PlusCircle, XCircle } from "lucide-react";
import { ClientRecord } from "./types";
import { fetchClients } from "./api";
import { LogClientPage } from "./components/LogClientPage";
import { MasterTablePage } from "./components/MasterTablePage";

type ActivePage = "log" | "table";

interface ToastState {
  message: string;
  type: "success" | "error";
}

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<ActivePage>("table");
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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

  const loadClients = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchClients();
      setClients(data);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not load clients.",
        "error"
      );
    } finally {
      setIsLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  const handleClientCreated = (created: ClientRecord) => {
    setClients((prev) => [created, ...prev]);
  };

  const handleClientUpdated = (updated: ClientRecord) => {
    setClients((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleClientDeleted = (id: number) => {
    setClients((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-slate-900">
      {/* Apple-minimal Glassmorphic Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold tracking-tight text-white shadow-sm">
              OT
            </div>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-slate-900">
                Outreach & Deal Tracker
              </span>
              <span className="hidden text-[11px] text-slate-400 sm:block">
                Local-first · SQLite
              </span>
            </div>
          </div>

          {/* 2-Page Segmented Control */}
          <nav
            aria-label="Primary pages"
            className="inline-flex rounded-2xl bg-slate-100 p-1 ring-1 ring-inset ring-slate-200/70"
          >
            <button
              type="button"
              onClick={() => setActivePage("log")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-medium transition-all ${
                activePage === "log"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Log Client
            </button>
            <button
              type="button"
              onClick={() => setActivePage("table")}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-medium transition-all ${
                activePage === "table"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              Master Table
              <span className="ml-0.5 rounded-full bg-slate-200/80 px-1.5 py-0.2 text-[10px] font-semibold text-slate-600">
                {clients.length}
              </span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        {activePage === "log" ? (
          <LogClientPage
            onClientCreated={handleClientCreated}
            onGoToTable={() => setActivePage("table")}
            onNotify={notify}
          />
        ) : (
          <MasterTablePage
            clients={clients}
            isLoading={isLoading}
            onClientUpdated={handleClientUpdated}
            onClientDeleted={handleClientDeleted}
            onGoToLog={() => setActivePage("log")}
            onNotify={notify}
          />
        )}
      </main>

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
