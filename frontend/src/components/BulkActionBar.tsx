import React, { useState } from "react";
import { CheckSquare, FolderInput, Trash2, X } from "lucide-react";
import { BatchRecord } from "../types";

interface BulkActionBarProps {
  selectedCount: number;
  totalCount: number;
  batches: BatchRecord[];
  currentBatchId?: number | null;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMoveToBatch: (targetBatchId: number) => Promise<void>;
  onDeleteSelected: () => Promise<void>;
}

export const BulkActionBar: React.FC<BulkActionBarProps> = ({
  selectedCount,
  totalCount,
  batches,
  currentBatchId,
  onSelectAll,
  onClearSelection,
  onMoveToBatch,
  onDeleteSelected,
}) => {
  const [showMoveMenu, setShowMoveMenu] = useState(false);
  const [isWorking, setIsWorking] = useState(false);

  if (selectedCount === 0) return null;

  const targetBatches = batches.filter((b) => b.id !== currentBatchId);

  const handleMove = async (batchId: number) => {
    setIsWorking(true);
    try {
      await onMoveToBatch(batchId);
      setShowMoveMenu(false);
    } finally {
      setIsWorking(false);
    }
  };

  const handleDelete = async () => {
    setIsWorking(true);
    try {
      await onDeleteSelected();
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="fixed bottom-5 left-1/2 z-40 w-[94vw] max-w-2xl -translate-x-1/2">
      <div className="relative flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-900 px-4 py-3 text-white shadow-2xl">
        {/* Left: Count + Select All */}
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-1 text-xs font-semibold">
            <CheckSquare className="h-3.5 w-3.5 text-blue-300" />
            {selectedCount} selected
          </span>
          {selectedCount < totalCount && (
            <button
              type="button"
              onClick={onSelectAll}
              className="text-xs font-medium text-blue-300 transition hover:text-blue-200"
            >
              Select all ({totalCount})
            </button>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {/* Move to another batch */}
          <div className="relative">
            <button
              type="button"
              disabled={isWorking}
              onClick={() => setShowMoveMenu((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <FolderInput className="h-3.5 w-3.5" />
              Move to Batch
            </button>

            {showMoveMenu && (
              <div className="absolute bottom-11 right-0 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 text-slate-800 shadow-2xl">
                <div className="border-b border-slate-100 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Move {selectedCount} client{selectedCount > 1 ? "s" : ""} to:
                </div>
                {targetBatches.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-400">
                    No other batches yet — create a new batch first.
                  </div>
                ) : (
                  <div className="max-h-52 overflow-y-auto">
                    {targetBatches.map((batch) => (
                      <button
                        key={batch.id}
                        type="button"
                        onClick={() => handleMove(batch.id)}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                      >
                        <span className="truncate">{batch.name}</span>
                        <span className="text-[11px] text-slate-400">
                          {batch.client_count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Delete Selected */}
          <button
            type="button"
            disabled={isWorking}
            onClick={handleDelete}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-500 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>

          {/* Clear */}
          <button
            type="button"
            onClick={() => {
              setShowMoveMenu(false);
              onClearSelection();
            }}
            className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
            title="Clear selection"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
