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
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Linkedin,
  Mail,
  Pencil,
  Play,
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
  addVaultFolderLink,
  createVaultLink,
  deleteVaultFile,
  deleteVaultLink,
  fetchVault,
  getVaultFileDownloadUrl,
  getVaultFilePreviewUrl,
  updateVaultFolder,
  updateVaultLink,
  uploadVaultFile,
  uploadVaultLinkImage,
} from "../api";

function extractYoutubeVideoId(url: string): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function extractEmailFromLink(link: VaultLink): string {
  const authMatch = link.url.match(/authuser=([^&#]+)/i);
  if (authMatch) return decodeURIComponent(authMatch[1]);
  if (link.notes && link.notes.includes("@")) return link.notes.trim();
  return "aeonnirvana@gmail.com";
}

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
  const [linkImageUrl, setLinkImageUrl] = useState("");
  const linkImageInputRef = useRef<HTMLInputElement>(null);

  // Folder / Document Vault state
  const [activeFolderId, setActiveFolderId] = useState<number | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<VaultFolder | null>(null);
  const [folderNameDraft, setFolderNameDraft] = useState("");
  const [folderDescDraft, setFolderDescDraft] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [previewFile, setPreviewFile] = useState<VaultFile | null>(null);
  const [folderLinkUrl, setFolderLinkUrl] = useState("");
  const [folderLinkTitle, setFolderLinkTitle] = useState("");
  const [copiedFileId, setCopiedFileId] = useState<number | null>(null);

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
    setLinkImageUrl(link.image_url || "");
    setShowAddLink(false);
  };

  const openNewLink = () => {
    setEditingLink(null);
    setLinkLabel("");
    setLinkCategory("other");
    setLinkUrl("");
    setLinkNotes("");
    setLinkImageUrl("");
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
          image_url: linkImageUrl.trim(),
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
          image_url: linkImageUrl.trim(),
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

  const handleUploadLinkImage = async (file: File) => {
    if (!editingLink) return;
    try {
      const updated = await uploadVaultLinkImage(editingLink.id, file);
      setLinkImageUrl(updated.image_url);
      setVault((prev) =>
        prev
          ? {
              ...prev,
              links: prev.links.map((l) => (l.id === updated.id ? updated : l)),
            }
          : prev
      );
      onNotify(`Updated image for ${updated.label}`, "success");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to upload image.",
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

  const handleUploadFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || !activeFolder || !vault) return;
      const maxFiles = vault.max_files_per_folder;
      const remaining = maxFiles - activeFolder.files.length;
      if (remaining <= 0) {
        onNotify(`This vault is full (${maxFiles} items max).`, "error");
        return;
      }

      const list = Array.from(files).slice(0, remaining);
      setIsUploading(true);
      let uploadedCount = 0;
      try {
        for (const file of list) {
          const isPdf =
            file.type === "application/pdf" ||
            file.name.toLowerCase().endsWith(".pdf");
          const isImg =
            file.type.startsWith("image/") ||
            /\.(png|jpe?g|webp|gif)$/i.test(file.name);
          if (!isPdf && !isImg) {
            onNotify(
              `Skipped "${file.name}" — only PDFs and images are supported.`,
              "error"
            );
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
            `Uploaded ${uploadedCount} file${uploadedCount > 1 ? "s" : ""} to ${
              activeFolder.name
            }`,
            "success"
          );
        }
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : "Failed to upload file.",
          "error"
        );
      } finally {
        setIsUploading(false);
      }
    },
    [activeFolder, vault, onNotify]
  );

  const handleAddFolderLink = useCallback(
    async (urlRaw: string, titleRaw: string = "") => {
      if (!activeFolder || !urlRaw.trim()) return;
      setIsUploading(true);
      try {
        const created = await addVaultFolderLink(
          activeFolder.id,
          urlRaw.trim(),
          titleRaw.trim()
        );
        setVault((prev) =>
          prev
            ? {
                ...prev,
                folders: prev.folders.map((f) =>
                  f.id === activeFolder.id
                    ? { ...f, files: [created, ...f.files] }
                    : f
                ),
              }
            : prev
        );
        setFolderLinkUrl("");
        setFolderLinkTitle("");
        onNotify(`Saved link to ${activeFolder.name}`, "success");
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : "Failed to add link.",
          "error"
        );
      } finally {
        setIsUploading(false);
      }
    },
    [activeFolder, onNotify]
  );

  // Global Ctrl+V Paste listener while a Vault folder modal is open (pastes images/screenshots OR links!)
  useEffect(() => {
    if (!activeFolder) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      const dt = e.clipboardData;
      if (!dt) return;

      // 1. Pasted image/file (works even if focused inside inputs)
      const pastedFiles: File[] = [];
      for (let i = 0; i < dt.items.length; i++) {
        const item = dt.items[i];
        if (item.kind === "file") {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleUploadFiles(pastedFiles);
        return;
      }

      // 2. Pasted URL text (only intercept if not typing into an input field)
      if (!isInputFocused) {
        const text = dt.getData("text/plain").trim();
        if (/^https?:\/\/\S+$/i.test(text)) {
          e.preventDefault();
          handleAddFolderLink(text);
        }
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [activeFolder, handleUploadFiles, handleAddFolderLink]);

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
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {vault.links.map((link) => {
            const ytVideoId =
              link.category === "demo" ? extractYoutubeVideoId(link.url) : null;
            const demoThumb =
              link.image_url ||
              (ytVideoId
                ? `https://img.youtube.com/vi/${ytVideoId}/hqdefault.jpg`
                : "");
            const gmailAddr =
              link.category === "gmail" ? extractEmailFromLink(link) : "";
            const gmailInitial = (gmailAddr[0] || "A").toUpperCase();

            return (
              <div
                key={link.id}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card transition hover:border-slate-300"
              >
                {/* Visual Preview Header per Category */}
                {link.category === "demo" ? (
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                    {demoThumb ? (
                      <a
                        href={link.url || "#"}
                        target={link.url ? "_blank" : undefined}
                        rel="noreferrer"
                        className="group relative block h-full w-full"
                      >
                        <img
                          src={demoThumb}
                          alt={link.label}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/35">
                          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-xl transition group-hover:scale-110">
                            <Play className="ml-1 h-6 w-6 fill-white" />
                          </div>
                        </div>
                        <span className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                          YouTube Demo
                        </span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openEditLink(link)}
                        className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400 transition hover:text-white"
                      >
                        <PlayCircle className="h-10 w-10 text-red-500" />
                        <span className="text-xs font-medium">
                          Click Edit to paste your YouTube demo video URL
                        </span>
                      </button>
                    )}
                  </div>
                ) : link.category === "youtube" ? (
                  <div className="relative h-36 w-full overflow-hidden bg-gradient-to-r from-red-600 via-rose-600 to-slate-900">
                    {link.image_url ? (
                      <img
                        src={link.image_url}
                        alt={`${link.label} banner`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-white/90">
                        <Youtube className="h-9 w-9" />
                        <span className="text-xs font-medium text-white/80">
                          {link.url
                            ? "Upload or paste banner image in Edit"
                            : "Paste your YouTube Channel URL to load banner"}
                        </span>
                      </div>
                    )}
                    <span className="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 rounded-lg bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                      <Youtube className="h-3.5 w-3.5 text-red-500" />
                      Channel Banner
                    </span>
                  </div>
                ) : link.category === "gmail" ? (
                  <div className="flex items-center gap-4 bg-gradient-to-r from-blue-50 via-white to-rose-50/70 px-5 py-5 border-b border-slate-100">
                    <div className="relative shrink-0">
                      {link.image_url ? (
                        <img
                          src={link.image_url}
                          alt={gmailAddr}
                          className="h-14 w-14 rounded-full object-cover ring-2 ring-white shadow-md"
                        />
                      ) : (
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-xl font-bold text-white ring-2 ring-white shadow-md">
                          {gmailInitial}
                        </div>
                      )}
                      {/* Official-style Gmail badge */}
                      <span
                        title="Gmail Account"
                        className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white shadow ring-1 ring-slate-200"
                      >
                        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5">
                          <path
                            fill="#EA4335"
                            d="M12 12.713L3.2 6.4A2 2 0 0 1 4.4 6h15.2a2 2 0 0 1 1.2.4L12 12.713z"
                          />
                          <path
                            fill="#4285F4"
                            d="M2 7.5V17a2 2 0 0 0 2 2h2V10.5L2 7.5z"
                          />
                          <path
                            fill="#34A853"
                            d="M22 7.5V17a2 2 0 0 1-2 2h-2V10.5l4-3z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M6 10.5V19h12v-8.5l-6 4.286L6 10.5z"
                          />
                        </svg>
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 ring-1 ring-slate-200">
                        Gmail Profile
                      </span>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {gmailAddr}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Connected outreach inbox & drafts
                      </p>
                    </div>
                  </div>
                ) : link.category === "linkedin" ? (
                  <div className="flex items-center gap-4 bg-gradient-to-r from-[#0A66C2]/10 via-sky-50/50 to-white px-5 py-5 border-b border-slate-100">
                    {link.image_url ? (
                      <img
                        src={link.image_url}
                        alt={link.label}
                        className="h-14 w-14 rounded-full object-cover ring-2 ring-white shadow-md"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0A66C2] text-white shadow-md">
                        <Linkedin className="h-7 w-7" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="inline-flex items-center rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#0A66C2] ring-1 ring-sky-200">
                        LinkedIn Profile
                      </span>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {link.label}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {link.notes || "Direct profile link for DM outreach"}
                      </p>
                    </div>
                  </div>
                ) : null}

                {/* Card Body & Controls */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200/70">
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
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          title="Edit link / image"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLink(link)}
                          className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete link"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="mt-2.5 truncate rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-500">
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
                          Copy Link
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
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: 9 Renamable Document Vault Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Universal Vaults (9 Renamable Cards · PDFs, Images & Links)
          </h2>
          <span className="text-xs text-slate-400">
            Drag & drop, upload, or Ctrl+V paste into any card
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
                      {count} / {vault.max_files_per_folder} items
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {totalSize > 0 ? formatBytes(totalSize) : count > 0 ? "Links" : "Empty"}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Preview of first 2 items */}
                {count > 0 && (
                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5">
                    {folder.files.slice(0, 2).map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center gap-1.5 truncate text-[11px] text-slate-500"
                      >
                        {f.item_type === "image" ? (
                          <ImageIcon className="h-3 w-3 shrink-0 text-emerald-500" />
                        ) : f.item_type === "link" ? (
                          <Link2 className="h-3 w-3 shrink-0 text-violet-500" />
                        ) : (
                          <FileText className="h-3 w-3 shrink-0 text-blue-500" />
                        )}
                        <span className="truncate">{f.original_name}</span>
                      </div>
                    ))}
                    {count > 2 && (
                      <div className="text-[11px] font-medium text-blue-600">
                        +{count - 2} more item{count - 2 > 1 ? "s" : ""}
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
              <div>
                <label className="label-apple">
                  Custom Thumbnail / Banner / Profile Photo{" "}
                  <span className="font-normal text-slate-400">
                    (auto-fetched for YouTube, or upload/paste below)
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={linkImageUrl}
                    onChange={(e) => setLinkImageUrl(e.target.value)}
                    placeholder="https://... or upload image"
                    className="input-apple flex-1"
                  />
                  {editingLink && (
                    <>
                      <input
                        ref={linkImageInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) handleUploadLinkImage(f);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => linkImageInputRef.current?.click()}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        title="Upload image"
                      >
                        <ImagePlus className="h-4 w-4" />
                        Upload
                      </button>
                    </>
                  )}
                </div>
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
                    {activeFolder.files.length} / {vault.max_files_per_folder} items (PDFs, Images & Links) · Up to{" "}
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
              {/* Dropzone: PDFs + Images + Ctrl+V Paste */}
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-5 text-center transition hover:border-blue-400 hover:bg-blue-50/40"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,application/pdf,image/*"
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
                    ? "Uploading..."
                    : "Drag & drop PDFs or images, click to browse, or press Ctrl+V to paste"}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Supports PDFs, screenshots/images (up to {vault.max_file_size_mb} MB), and pasted links ·{" "}
                  {vault.max_files_per_folder - activeFolder.files.length} slot(s) left
                </p>
              </div>

              {/* Inline Add Link Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddFolderLink(folderLinkUrl, folderLinkTitle);
                }}
                className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3"
              >
                <Link2 className="ml-1 h-4 w-4 shrink-0 text-violet-600" />
                <input
                  type="text"
                  value={folderLinkTitle}
                  onChange={(e) => setFolderLinkTitle(e.target.value)}
                  placeholder="Link title (optional)"
                  className="w-36 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none sm:w-44"
                />
                <input
                  type="text"
                  required
                  value={folderLinkUrl}
                  onChange={(e) => setFolderLinkUrl(e.target.value)}
                  placeholder="Paste any URL (https://...)"
                  className="min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isUploading || !folderLinkUrl.trim()}
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Link
                </button>
              </form>

              {/* Items List (PDFs, Images, Links) */}
              {activeFolder.files.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  No PDFs, images, or links stored in {activeFolder.name} yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80">
                  {activeFolder.files.map((file) => {
                    const isImage = file.item_type === "image";
                    const isLink = file.item_type === "link";
                    return (
                      <div
                        key={file.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/80"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          {isImage ? (
                            <img
                              src={getVaultFilePreviewUrl(file.id)}
                              alt={file.original_name}
                              onClick={() => setPreviewFile(file)}
                              className="h-11 w-11 shrink-0 cursor-pointer rounded-xl object-cover ring-1 ring-slate-200"
                            />
                          ) : isLink ? (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                              <Link2 className="h-4 w-4" />
                            </div>
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                              <FileText className="h-4 w-4" />
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {file.original_name}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {isLink
                                ? file.link_url
                                : `${formatBytes(file.file_size_bytes)} · ${
                                    isImage ? "Image" : "PDF"
                                  } · ${file.uploaded_at.slice(0, 10)}`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isLink ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await navigator.clipboard.writeText(file.link_url);
                                  setCopiedFileId(file.id);
                                  onNotify("Copied link", "success");
                                  window.setTimeout(() => setCopiedFileId(null), 2000);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {copiedFileId === file.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                Copy
                              </button>
                              <a
                                href={file.link_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-violet-700"
                              >
                                Open
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            </>
                          ) : (
                            <>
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
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteFile(activeFolder.id, file)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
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
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100">
              {previewFile.item_type === "image" ? (
                <img
                  src={getVaultFilePreviewUrl(previewFile.id)}
                  alt={previewFile.original_name}
                  className="max-h-full max-w-full object-contain p-4"
                />
              ) : (
                <iframe
                  src={getVaultFilePreviewUrl(previewFile.id)}
                  title={previewFile.original_name}
                  className="h-full w-full border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
