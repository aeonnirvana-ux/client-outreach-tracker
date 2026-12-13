import React, { useEffect, useRef } from "react";
import { Download, ExternalLink, FileText, RefreshCw, X } from "lucide-react";
import { ClientRecord } from "../types";
import { getPdfDownloadUrl, getPdfPreviewUrl } from "../api";

interface PdfPreviewModalProps {
  client: ClientRecord | null;
  onClose: () => void;
  onReplacePdf: (client: ClientRecord, file: File) => Promise<void>;
}

export const PdfPreviewModal: React.FC<PdfPreviewModalProps> = ({
  client,
  onClose,
  onReplacePdf,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!client) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [client, onClose]);

  if (!client || !client.pdf_filename) return null;

  const previewUrl = getPdfPreviewUrl(client.id, client.pdf_uploaded_at);
  const downloadUrl = getPdfDownloadUrl(client.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <FileText className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">
                {client.pdf_original_name || client.pdf_filename}
              </h3>
              <p className="truncate text-xs text-slate-500">
                {client.company_name} · {client.client_name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) {
                  await onReplacePdf(client, file);
                }
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace PDF
            </button>
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              New Tab
            </a>
            <a
              href={downloadUrl}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="ml-1 rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* PDF Viewer */}
        <div className="flex-1 bg-slate-100">
          <iframe
            key={previewUrl}
            src={previewUrl}
            title={client.pdf_original_name || "PDF Preview"}
            className="h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  );
};
