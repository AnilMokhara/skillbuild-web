"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { api, supabase } from "@/lib/api";
import {
  Check,
  Code2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Presentation,
  Search,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";

type StudentFile = {
  id: string;
  filename: string;
  file_type?: string;
  unit_label?: string;
  file_size_bytes: number;
  page_count: number;
  chunk_count: number;
  created_at: string;
};

type FilterKey = "all" | "starred" | "pdf" | "slides" | "docs" | "images" | "other";

const MAX_FILES = 10;
const ACCEPTED_TYPES =
  ".pdf,.pptx,.docx,.xlsx,.csv,.png,.jpg,.jpeg,.webp,.txt,.md,.py,.sql,.json,.js,.ts,.tsx,.jsx,.html,.css,.c,.cpp,.java,.xml,.yaml,.yml";

const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "starred", label: "Starred" },
  { key: "pdf", label: "PDF" },
  { key: "slides", label: "Slides" },
  { key: "docs", label: "Docs" },
  { key: "images", label: "Images" },
  { key: "other", label: "Sheets & Code" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUnits(doc: StudentFile): string {
  const label = (doc.unit_label || "p.").toLowerCase();
  const n = doc.page_count || 1;
  if (label === "image") return "Image OCR";
  if (label === "slide") return `${n} ${n === 1 ? "slide" : "slides"}`;
  if (label === "sheet") return `${n} ${n === 1 ? "sheet" : "sheets"}`;
  if (label === "section") return `${n} ${n === 1 ? "section" : "sections"}`;
  if (label === "part") return `${n} ${n === 1 ? "part" : "parts"}`;
  return `${n} ${n === 1 ? "page" : "pages"}`;
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function getCategory(doc: StudentFile): Exclude<FilterKey, "all" | "starred"> {
  const ft = (doc.file_type || "").toLowerCase();
  if (ft === "pdf") return "pdf";
  if (ft === "pptx" || ft === "ppt") return "slides";
  if (ft === "docx" || ft === "doc" || ft === "txt" || ft === "md") return "docs";
  if (ft === "image" || ft === "png" || ft === "jpg" || ft === "jpeg" || ft === "webp") {
    return "images";
  }
  return "other";
}

function getFileVisual(fileType?: string) {
  const ft = (fileType || "pdf").toLowerCase();
  if (ft === "pdf") {
    return {
      Icon: FileText,
      iconWrap: "bg-red-50 text-red-600 border-red-200/80",
      badge: "border-red-200 bg-red-50 text-red-700",
    };
  }
  if (ft === "pptx") {
    return {
      Icon: Presentation,
      iconWrap: "bg-amber-50 text-amber-600 border-amber-200/80",
      badge: "border-amber-200 bg-amber-50 text-amber-700",
    };
  }
  if (ft === "docx") {
    return {
      Icon: FileText,
      iconWrap: "bg-sky-50 text-sky-600 border-sky-200/80",
      badge: "border-sky-200 bg-sky-50 text-sky-700",
    };
  }
  if (ft === "xlsx" || ft === "csv") {
    return {
      Icon: FileSpreadsheet,
      iconWrap: "bg-emerald-50 text-emerald-600 border-emerald-200/80",
      badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (ft === "image") {
    return {
      Icon: ImageIcon,
      iconWrap: "bg-fuchsia-50 text-fuchsia-600 border-fuchsia-200/80",
      badge: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-700",
    };
  }
  return {
    Icon: Code2,
    iconWrap: "bg-purple-50 text-purple-700 border-purple-200/80",
    badge: "border-purple-200 bg-purple-50 text-purple-700",
  };
}

export default function MyFilesPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [files, setFiles] = useState<StudentFile[]>([]);
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [tagsMap, setTagsMap] = useState<Record<string, string>>({});
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterKey>("all");
  const [dragging, setDragging] = useState(false);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadingName, setUploadingName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function loadFiles() {
    setLoading(true);
    setError("");
    try {
      const res = await api("/documents");
      if (!res.ok) {
        setError(`Failed to load files (${res.status}): ${await res.text()}`);
        return;
      }
      const data = await res.json();
      setFiles(data.documents ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load files");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function init() {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.push("/");
        return;
      }
      const uid = data.session.user.id;
      setUserId(uid);
      try {
        const rawStars = localStorage.getItem(`skillbuild_starred_files_${uid}`);
        if (rawStars) {
          const parsed = JSON.parse(rawStars);
          if (Array.isArray(parsed)) setStarredIds(parsed);
        }
        const rawTags = localStorage.getItem(`skillbuild_file_tags_${uid}`);
        if (rawTags) {
          const parsed = JSON.parse(rawTags);
          if (parsed && typeof parsed === "object") setTagsMap(parsed);
        }
      } catch {}
      await loadFiles();
    }
    init();
  }, [router]);

  function persistTags(next: Record<string, string>) {
    setTagsMap(next);
    if (userId) {
      try {
        localStorage.setItem(`skillbuild_file_tags_${userId}`, JSON.stringify(next));
      } catch {}
    }
  }

  function saveTag(id: string) {
    const cleaned = tagDraft.trim().slice(0, 24);
    const next = { ...tagsMap };
    if (cleaned) {
      next[id] = cleaned;
    } else {
      delete next[id];
    }
    persistTags(next);
    setEditingTagId(null);
    setTagDraft("");
  }

  function toggleStar(id: string) {
    setStarredIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [id, ...prev];
      if (userId) {
        try {
          localStorage.setItem(
            `skillbuild_starred_files_${userId}`,
            JSON.stringify(next)
          );
        } catch {}
      }
      return next;
    });
  }

  async function uploadFile(file: File) {
    setError("");

    if (files.length >= MAX_FILES) {
      setError(`You have reached the ${MAX_FILES}-file limit. Delete an old file to upload a new one.`);
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("File exceeds the 5 MB limit.");
      return;
    }

    setUploading(true);
    setUploadingName(file.name);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await api("/documents/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        let detail = `Upload failed (${res.status})`;
        try {
          const body = await res.json();
          if (body?.detail) detail = String(body.detail);
        } catch {
          detail = await res.text();
        }
        setError(detail);
        return;
      }

      const data = await res.json();
      if (data.document) {
        const doc: StudentFile = data.document;
        setFiles((prev) => [doc, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      setUploadingName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) void uploadFile(file);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (uploading || files.length >= MAX_FILES) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void uploadFile(file);
  }

  async function handleDelete(doc: StudentFile) {
    setDeletingId(doc.id);
    setConfirmDeleteId(null);
    setError("");
    try {
      const res = await api(`/documents/${doc.id}`, { method: "DELETE" });
      if (!res.ok) {
        setError(`Delete failed (${res.status}): ${await res.text()}`);
        return;
      }
      setFiles((prev) => prev.filter((d) => d.id !== doc.id));
      setStarredIds((prev) => prev.filter((id) => id !== doc.id));
      if (tagsMap[doc.id]) {
        const next = { ...tagsMap };
        delete next[doc.id];
        persistTags(next);
      }
    } finally {
      setDeletingId(null);
    }
  }

  const uniqueTags = useMemo(() => {
    const fileIds = new Set(files.map((f) => f.id));
    const set = new Set<string>();
    for (const [id, tag] of Object.entries(tagsMap)) {
      if (fileIds.has(id) && tag.trim()) set.add(tag.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [files, tagsMap]);

  const filteredFiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    const starredSet = new Set(starredIds);

    return files
      .filter((doc) => {
        const docTag = (tagsMap[doc.id] || "").trim();
        if (q && !doc.filename.toLowerCase().includes(q) && !docTag.toLowerCase().includes(q)) {
          return false;
        }
        if (activeTag && docTag !== activeTag) return false;
        if (activeFilter === "all") return true;
        if (activeFilter === "starred") return starredSet.has(doc.id);
        return getCategory(doc) === activeFilter;
      })
      .sort((a, b) => {
        const aStar = starredSet.has(a.id) ? 1 : 0;
        const bStar = starredSet.has(b.id) ? 1 : 0;
        if (aStar !== bStar) return bStar - aStar;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [files, starredIds, tagsMap, search, activeFilter, activeTag]);

  const atLimit = files.length >= MAX_FILES;

  return (
    <AppShell>
      <div
        className="space-y-5"
        onDragOver={(e) => {
          e.preventDefault();
          if (!uploading && !atLimit) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          disabled={uploading || atLimit}
          onChange={handleFileChange}
          className="hidden"
          id="study-file-upload-input"
        />

        {/* Compact Header Row */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#140d29]">
              Library
            </h1>
            <span className="rounded-full border border-purple-200 bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700">
              {files.length} / {MAX_FILES}
            </span>
          </div>

          <label
            htmlFor="study-file-upload-input"
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-2xs transition ${
              uploading || atLimit
                ? "cursor-not-allowed bg-purple-400"
                : "cursor-pointer bg-purple-600 hover:bg-purple-500"
            }`}
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Indexing...
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Upload
              </>
            )}
          </label>
        </header>

        {/* Active Indexing Banner */}
        {uploading && uploadingName && (
          <div className="flex items-center gap-2.5 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-xs font-medium text-purple-800">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-purple-600" />
            <span className="truncate">
              Extracting and indexing <strong>{uploadingName}</strong> for AI Tutor...
            </span>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="Dismiss error"
              className="text-red-500 hover:text-red-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Search + Filter Strip */}
        {files.length > 0 && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes, PDFs, or subject tags..."
                className="w-full rounded-xl border border-purple-200/80 bg-white py-2.5 pl-10 pr-9 text-sm text-[#140d29] shadow-2xs outline-none transition focus:border-purple-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {FILTER_TABS.map((tab) => {
                const isActive = activeFilter === tab.key && !activeTag;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setActiveFilter(tab.key);
                      setActiveTag(null);
                    }}
                    className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-purple-600 text-white shadow-2xs"
                        : "border border-purple-200/80 bg-white text-slate-600 hover:bg-purple-50 hover:text-purple-700"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}

              {uniqueTags.map((tag) => {
                const isActive = activeTag === tag;
                return (
                  <button
                    key={`tag-${tag}`}
                    type="button"
                    onClick={() => {
                      setActiveTag(isActive ? null : tag);
                      setActiveFilter("all");
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    <Tag className="h-3 w-3" />
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Content Area */}
        {loading ? (
          <div className="rounded-2xl border border-purple-200/80 bg-white p-8 text-center text-xs text-slate-500">
            Loading your library...
          </div>
        ) : files.length === 0 ? (
          /* Empty Dropzone */
          <label
            htmlFor="study-file-upload-input"
            className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-10 text-center transition ${
              dragging
                ? "border-purple-500 bg-purple-50"
                : "border-purple-200 bg-white hover:border-purple-400 hover:bg-purple-50/40"
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-100 text-purple-700">
              <FolderOpen className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#140d29]">
                Drop your syllabus, lecture notes, or PYQs here
              </p>
              <p className="text-xs text-slate-500">
                PDF, PPTX, DOCX, XLSX, images, or code &middot; Max 5 MB &middot; Private to your account
              </p>
            </div>
          </label>
        ) : filteredFiles.length === 0 ? (
          <div className="rounded-2xl border border-purple-200/80 bg-white p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-[#140d29]">
              No matching files
            </p>
            <p className="text-xs text-slate-500">
              Try a different keyword or switch back to All.
            </p>
          </div>
        ) : (
          /* File Cards Grid */
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredFiles.map((doc) => {
              const { Icon, iconWrap, badge } = getFileVisual(doc.file_type);
              const isStarred = starredIds.includes(doc.id);
              const isDeleting = deletingId === doc.id;
              const isConfirming = confirmDeleteId === doc.id;
              const isEditingTag = editingTagId === doc.id;
              const subjectTag = tagsMap[doc.id] || "";

              return (
                <div
                  key={doc.id}
                  className="group flex flex-col justify-between gap-3 rounded-2xl border border-purple-200/80 bg-white p-4 shadow-2xs transition hover:border-purple-400 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${iconWrap}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <p
                          title={doc.filename}
                          className="truncate text-sm font-bold text-[#140d29]"
                        >
                          {doc.filename}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span
                            className={`rounded border px-1.5 py-0.2 font-mono text-[10px] font-semibold uppercase ${badge}`}
                          >
                            {doc.file_type || "pdf"}
                          </span>
                          <span>{formatUnits(doc)}</span>
                          <span>&middot;</span>
                          <span>{formatBytes(doc.file_size_bytes)}</span>
                          {doc.created_at && (
                            <>
                              <span>&middot;</span>
                              <span>{formatShortDate(doc.created_at)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Actions */}
                    <div className="flex shrink-0 items-center gap-1">
                      {isConfirming ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => handleDelete(doc)}
                            className="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleStar(doc.id)}
                            aria-label={isStarred ? "Unstar file" : "Star file"}
                            className={`rounded-lg p-1.5 transition ${
                              isStarred
                                ? "text-amber-500 hover:bg-amber-50"
                                : "text-slate-400 hover:bg-purple-50 hover:text-purple-700"
                            }`}
                          >
                            <Star
                              className={`h-4 w-4 ${isStarred ? "fill-amber-400" : ""}`}
                            />
                          </button>

                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => setConfirmDeleteId(doc.id)}
                            aria-label="Delete file"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                          >
                            {isDeleting ? (
                              <Loader2 className="h-4 w-4 animate-spin text-red-500" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Subject Tag Row */}
                  <div className="flex items-center gap-2 border-t border-purple-100/80 pt-2.5">
                    {isEditingTag ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          saveTag(doc.id);
                        }}
                        className="flex flex-1 items-center gap-1.5"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={tagDraft}
                          onChange={(e) => setTagDraft(e.target.value)}
                          placeholder="Subject tag (e.g. ML, DSA, GATE)"
                          maxLength={24}
                          className="flex-1 rounded-lg border border-purple-300 bg-[#f6f3ff] px-2.5 py-1 text-xs text-[#140d29] outline-none focus:border-purple-600"
                        />
                        <button
                          type="submit"
                          aria-label="Save tag"
                          className="rounded-lg bg-purple-600 p-1.5 text-white hover:bg-purple-500"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel tag edit"
                          onClick={() => {
                            setEditingTagId(null);
                            setTagDraft("");
                          }}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : subjectTag ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTagId(doc.id);
                          setTagDraft(subjectTag);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100"
                      >
                        <Tag className="h-3 w-3" />
                        {subjectTag}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTagId(doc.id);
                          setTagDraft("");
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition hover:text-purple-700"
                      >
                        <Tag className="h-3 w-3" />
                        Add subject tag
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Subtle Footer Hint */}
        {files.length > 0 && (
          <p className="text-xs text-slate-500">
            Private to your account &middot; Max 5 MB per file &middot; Enable{" "}
            <span className="font-semibold text-purple-700">Use My Files</span>{" "}
            inside any topic&apos;s AI Tutor to study from these uploads.
          </p>
        )}
      </div>
    </AppShell>
  );
}
