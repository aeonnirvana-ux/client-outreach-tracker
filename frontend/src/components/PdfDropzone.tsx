import React, { useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";

interface PdfDropzoneProps {
  selectedFile: File | null;
  existingFileName?: string | null;
  onSelectFile: (file: File | null) => void;
  onRemoveExisting?: () => void;
  compact?: boolean;
}

export const PdfDropzone: React.FC<PdfDropzoneProps> = ({
  selectedFile,
  existingFileName,
  onSelectFile,
  onRemoveExisting,
  compact = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = (files: FileList | null) => {
    setError(null);
    if (!files || files.length === 0) return;
    const file = files[0];
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please select a valid .pdf file.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("PDF must be 25 MB or smaller.");
      return;
    }
    onSelectFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`group relative cursor-pointer rounded-2xl border-2 border-dashed transition-all duration-150 ${
          compact ? "p-4" : "p-6"
        } ${
          isDragging
            ? "border-blue-500 bg-blue-50/70"
            : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />

        {selectedFile ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(0)} KB · Ready to save
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectFile(null);
              }}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              title="Clear selected PDF"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : existingFileName ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">
                  {existingFileName}
                </p>
                <p className="text-xs text-slate-500">
                  Drop a new PDF here or click to replace
                </p>
              </div>
            </div>
            {onRemoveExisting && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemoveExisting();
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
              >
                Remove
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center">
            <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-500 shadow-sm ring-1 ring-slate-200/80 transition group-hover:text-blue-600">
              <Upload className="h-4 w-4" />
            </div>
            <p className="text-sm font-medium text-slate-700">
              Drag & drop PDF here, or <span className="text-blue-600">browse</span>
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              Proposal, payment structure, or signed agreement (.pdf up to 25 MB)
            </p>
          </div>
        )}
      </div>

      {error && <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
};
