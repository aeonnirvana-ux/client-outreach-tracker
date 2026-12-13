import React, { useEffect, useState } from "react";
import { FolderPlus, X } from "lucide-react";
import { BatchRecord } from "../types";

interface CreateBatchModalProps {
  isOpen: boolean;
  existingBatches: BatchRecord[];
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export const CreateBatchModal: React.FC<CreateBatchModalProps> = ({
  isOpen,
  existingBatches,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    // Suggest the next sequential batch name (e.g. Batch 2, Batch 3...)
    const nextNum = existingBatches.length + 1;
    let candidate = `Batch ${nextNum}`;
    const existingNames = new Set(existingBatches.map((b) => b.name.toLowerCase()));
    let n = nextNum;
    while (existingNames.has(candidate.toLowerCase())) {
      n += 1;
      candidate = `Batch ${n}`;
    }
    setName(candidate);
  }, [isOpen, existingBatches]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);
    try {
      await onCreate(name.trim());
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <FolderPlus className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Create New Batch
              </h3>
              <p className="text-xs text-slate-500">
                Group your outreach campaigns into clean batches
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label htmlFor="new-batch-name" className="label-apple">
              Batch Name
            </label>
            <input
              id="new-batch-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Batch 2, Staffing US Wave 2"
              className="input-apple"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {isSubmitting ? "Creating..." : "Create Batch"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
