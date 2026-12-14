import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderLock,
  Globe,
  Linkedin,
  Mail,
  Pencil,
  PlayCircle,
  Plus,
  Trash2,
  Upload,
  X,
  Youtube,
} from "lucide-react";
import {
  VaultData,
  VaultFile,
  VaultFolder,
  VaultLink,
  VaultLinkCategory,
} from "../types";
import {
  createVaultLink,
  deleteVaultFile,
  deleteVaultLink,
  fetchVault,
  getVaultFileDownloadUrl,
  getVaultFilePreviewUrl,
  updateVaultFolder,
  updateVaultLink,
  uploadVaultFile,
} from "../api";

interface VaultPageProps {
  onNotify: (message: string, type?: "success" | "error") => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function getCategoryIcon(category: VaultLinkCategory) {
  switch (category) {
    case "demo":
      return <PlayCircle className="h-4 w-4 text-rose-600" />;
    case "youtube":
      return <Youtube className="h-4 w-4 text-red-600" />;
    case "gmail":
      return <Mail className="h-4 w-4 text-blue-600" />;
    case "linkedin":
      return <Linkedin className="h-4 w-4 text-[#0A66C2]" />;
    default:
      return <Globe className="h-4 w-4 text-slate-600" />;
  }
}

export const VaultPage: React.FC<VaultPageProps> = ({ onNotify }) => {
  const [vault, setVault] = useState<VaultData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Links state
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [editingLink, setEditingLink] = useState<VaultLink | null>(null);
  const [showAddLink, setShowAddLink] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkCategory, setLinkCategory] = useState<VaultLinkCategory>("other");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkNotes, setLinkNotes] = useState("");

  // Folder / Document Vault state
  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<VaultFolder | null>(null);
  const [folderNameDraft, setFolderNameDraft] = useState("");
  const [folderDescDraft, setFolderDescDraft] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [previewFile, setPreviewFile] = useState<VaultFile | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadVault = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await fetchVault();
      setVault(data);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Could not load Vault.",
        "error"
      );
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadVault();
  }, [loadVault]);

  const activeFolder =
    vault?.folders.find((f) => f.id === activeFolderId) ?? null;

  const handleCopyUrl = async (link: VaultLink) => {
    if (!link.url) {
      onNotify("Add a URL first by clicking Edit.", "error");
      return;
    }
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      onNotify(`Copied ${link.label} link`, "success");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify("Could not copy to clipboard.", "error");
    }
  };

  const openEditLink = (link: VaultLink) => {
    setEditingLink(link);
    setLinkLabel(link.label);
    setLinkCategory(link.category);
    setLinkUrl(link.url);
    setLinkNotes(link.notes);
    setShowAddLink(false);
  };

  const openNewLink = () => {
    setEditingLink(null);
    setLinkLabel("");
    setLinkCategory("other");
    setLinkUrl("");
    setLinkNotes("");
    setShowAddLink(true);
  };

  const handleSaveLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkLabel.trim()) return;
    try {
      if (editingLink) {
        const updated = await updateVaultLink(editingLink.id, {
          label: linkLabel.trim(),
          category: linkCategory,
          url: linkUrl.trim(),
          notes: linkNotes.trim(),
        });
        setVault((prev) =>
          prev
            ? {
                ...prev,
                links: prev.links.map((l) => (l.id === updated.id ? updated : l)),
              }
            : prev
        );
        onNotify(`Saved ${updated.label}`, "success");
        setEditingLink(null);
      } else {
        const created = await createVaultLink({
          label: linkLabel.trim(),
          category: linkCategory,
          url: linkUrl.trim(),
          notes: linkNotes.trim(),
        });
        setVault((prev) =>
          prev ? { ...prev, links: [...prev.links, created] } : prev
        );
        onNotify(`Added ${created.label}`, "success");
        setShowAddLink(false);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to save link.",
        "error"
      );
    }
  };

  const handleDeleteLink = async (link: VaultLink) => {
    if (!window.confirm(`Remove "${link.label}" from Vault?`)) return;
    try {
      await deleteVaultLink(link.id);
      setVault((prev) =>
        prev
          ? { ...prev, links: prev.links.filter((l) => l.id !== link.id) }
          : prev
      );
      onNotify(`Removed ${link.label}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to delete.", "error");
    }
  };

  const handleSaveFolderRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingFolder || !folderNameDraft.trim()) return;
    try {
      const updated = await updateVaultFolder(renamingFolder.id, {
        name: folderNameDraft.trim(),
        description: folderDescDraft.trim(),
      });
      setVault((prev) =>
        prev
          ? {
              ...prev,
              folders: prev.folders.map((f) =>
                f.id === updated.id ? updated : f
              ),
            }
          : prev
      );
      onNotify(`Renamed vault to "${updated.name}"`, "success");
      setRenamingFolder(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Rename failed.", "error");
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !activeFolder || !vault) return;
    const maxFiles = vault.max_files_per_folder;
    const remaining = maxFiles - activeFolder.files.length;
    if (remaining <= 0) {
      onNotify(`This vault is full (${maxFiles} PDFs max).`, "error");
      return;
    }

    const list = Array.from(files).slice(0, remaining);
    setIsUploading(true);
    let uploadedCount = 0;
    try {
      for (const file of list) {
        if (
          file.type !== "application/pdf" &&
          !file.name.toLowerCase().endsWith(".pdf")
        ) {
          onNotify(`Skipped "${file.name}" — only PDFs allowed.`, "error");
          continue;
        }
        const uploaded = await uploadVaultFile(activeFolder.id, file);
        uploadedCount += 1;
        setVault((prev) =>
          prev
            ? {
                ...prev,
                folders: prev.folders.map((f) =>
                  f.id === activeFolder.id
                    ? { ...f, files: [uploaded, ...f.files] }
                    : f
                ),
              }
            : prev
        );
      }
      if (uploadedCount > 0) {
        onNotify(
          `Uploaded ${uploadedCount} PDF${uploadedCount > 1 ? "s" : ""} to ${
            activeFolder.name
          }`,
          "success"
        );
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload PDF.",
        "error"
      );
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = async (folderId: number, file: VaultFile) => {
    if (!window.confirm(`Delete "${file.original_name}" from this vault?`))
      return;
    try {
      await deleteVaultFile(file.id);
      setVault((prev) =>
        prev
          ? {
              ...prev,
              folders: prev.folders.map((f) =>
                f.id === folderId
                  ? { ...f, files: f.files.filter((x) => x.id !== file.id) }
                  : f
              ),
            }
          : prev
      );
      onNotify(`Deleted ${file.original_name}`, "success");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Delete failed.", "error");
    }
  };

  if (isLoading || !vault) {
    return (
      <div className="py-20 text-center text-sm text-slate-400">
        Loading your Vault...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Vault
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Your quick-access Demo YouTube video, social/email profiles, and 9 renamable PDF document vaults (up to {vault.max_files_per_folder} PDFs & {vault.max_file_size_mb} MB per file).
          </p>
        </div>
        <button
          type="button"
          onClick={openNewLink}
          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Profile / Link
        </button>
      </div>

      {/* Section 1: Demo Video & Profiles */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Demo Video & Profiles
        </h2>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {vault.links.map((link) => (
            <div
              key={link.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-card transition hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200/70">
                      {getCategoryIcon(link.category)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {link.label}
                      </h3>
                      {link.notes && (
                        <p className="truncate text-[11px] text-slate-400">
                          {link.notes}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEditLink(link)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Edit link"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLink(link)}
                      className="rounded-lg p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete link"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="mt-3 truncate rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
                  {link.url || "No URL added yet — click Edit"}
                </p>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyUrl(link)}
                  disabled={!link.url}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                >
                  {copiedId === link.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
                {link.url ? (
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-blue-600"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => openEditLink(link)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    + Add URL
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: 9 Renamable Document Vault Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Document Vaults (9 Renamable Cards · Up to {vault.max_files_per_folder} PDFs Each)
          </h2>
          <span className="text-xs text-slate-400">
            Click any card to upload, preview, or download PDFs
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {vault.folders.map((folder) => {
            const count = folder.files.length;
            const totalSize = folder.files.reduce(
              (sum, f) => sum + (f.file_size_bytes || 0),
              0
            );
            const pct = Math.min(
              100,
              Math.round((count / vault.max_files_per_folder) * 100)
            );

            return (
              <div
                key={folder.id}
                onClick={() => setActiveFolderId(folder.id)}
                className="group cursor-pointer rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card transition-all hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white transition group-hover:bg-blue-600">
                      <FolderLock className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-slate-900">
                        {folder.name}
                      </h3>
                      <p className="truncate text-xs text-slate-400">
                        {folder.description || `Vault slot #${folder.slot_index}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingFolder(folder);
                      setFolderNameDraft(folder.name);
                      setFolderDescDraft(folder.description || "");
                    }}
                    className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                    title="Rename vault card"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Capacity bar */}
                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">
                      {count} / {vault.max_files_per_folder} PDFs
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {totalSize > 0 ? formatBytes(totalSize) : "Empty"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Preview of first 2 files */}
                {count > 0 && (
                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5">
                    {folder.files.slice(0, 2).map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-1.5 truncate text-[11px] text-slate-500"
                      >
                        <FileText className="h-3 w-3 shrink-0 text-blue-500" />
                        <span className="truncate">{f.original_name}</span>
                      </div>
                    ))}
                    {count > 2 && (
                      <div className="text-[11px] font-medium text-blue-600">
                        +{count - 2} more PDF{count - 2 > 1 ? "s" : ""}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Link Modal */}
      {(showAddLink || editingLink) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => {
            setShowAddLink(false);
            setEditingLink(null);
          }}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingLink ? `Edit ${editingLink.label}` : "Add Profile / Link"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddLink(false);
                  setEditingLink(null);
                }}
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLink} className="space-y-4 px-6 py-5">
              <div>
                <label className="label-apple">Label *</label>
                <input
                  type="text"
                  required
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="e.g. Demo YouTube Video"
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Category</label>
                <select
                  value={linkCategory}
                  onChange={(e) =>
                    setLinkCategory(e.target.value as VaultLinkCategory)
                  }
                  className="input-apple"
                >
                  <option value="demo">Demo Video</option>
                  <option value="youtube">YouTube Profile</option>
                  <option value="gmail">Gmail</option>
                  <option value="linkedin">LinkedIn</option>
                  <option value="other">Other Link</option>
                </select>
              </div>
              <div>
                <label className="label-apple">URL</label>
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Notes (optional)</label>
                <input
                  type="text"
                  value={linkNotes}
                  onChange={(e) => setLinkNotes(e.target.value)}
                  placeholder="Short note"
                  className="input-apple"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddLink(false);
                    setEditingLink(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Save Link
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Vault Card Modal */}
      {renamingFolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setRenamingFolder(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Rename Vault Card
              </h3>
              <button
                type="button"
                onClick={() => setRenamingFolder(null)}
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveFolderRename} className="space-y-4 px-6 py-5">
              <div>
                <label className="label-apple">Vault Name *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={folderNameDraft}
                  onChange={(e) => setFolderNameDraft(e.target.value)}
                  placeholder="e.g. Proposals, Signed Contracts, Pitch Decks"
                  className="input-apple"
                />
              </div>
              <div>
                <label className="label-apple">Description (optional)</label>
                <input
                  type="text"
                  value={folderDescDraft}
                  onChange={(e) => setFolderDescDraft(e.target.value)}
                  placeholder="What documents go in this vault?"
                  className="input-apple"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenamingFolder(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Open Vault Folder Drawer/Modal */}
      {activeFolder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
          onClick={() => setActiveFolderId(null)}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-white">
                  <FolderLock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    {activeFolder.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {activeFolder.files.length} / {vault.max_files_per_folder} PDFs · Up to{" "}
                    {vault.max_file_size_mb} MB per file
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Dropzone */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/80">
                  <Upload className="h-4 w-4" />
                </div>
                <p className="text-sm font-medium text-slate-700">
                  {isUploading
                    ? "Uploading PDF(s)..."
                    : "Drag & drop PDFs here, or click to browse"}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Supports multiple PDFs at once · Up to {vault.max_file_size_mb} MB per file ·{" "}
                  {vault.max_files_per_folder - activeFolder.files.length} slot(s) left
                </p>
              </div>

              {/* Files List */}
              {activeFolder.files.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No PDFs stored in {activeFolder.name} yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
                  {activeFolder.files.map((file) => (
                    <div
                      key={file.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {file.original_name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {formatBytes(file.file_size_bytes)} · Uploaded{" "}
                            {file.uploaded_at.slice(0, 10)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(file)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Preview
                        </button>
                        <a
                          href={getVaultFileDownloadUrl(file.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(activeFolder.id, file)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete PDF"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vault PDF Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-sm"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
              <div className="min-w-0">
                <h4 className="truncate text-sm font-semibold text-slate-900">
                  {previewFile.original_name}
                </h4>
                <p className="text-xs text-slate-400">
                  {formatBytes(previewFile.file_size_bytes)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={getVaultFileDownloadUrl(previewFile.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe
                src={getVaultFilePreviewUrl(previewFile.id)}
                title={previewFile.original_name}
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
