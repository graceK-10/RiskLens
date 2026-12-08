"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import {
  ApiError,
  deleteDocument,
  fetchDocumentDetail,
  fetchDocuments,
  fetchMyProfile,
  searchDocumentsSemantic,
  uploadDocument,
} from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type {
  DocumentDetail,
  DocumentItem,
  RetrievedChunk,
  UserProfile,
} from "@/types/api";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentsPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [filenameFilter, setFilenameFilter] = useState("");
  const [filtering, setFiltering] = useState(false);

  const [semanticQuery, setSemanticQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<RetrievedChunk[] | null>(
    null
  );

  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      router.replace("/login");
      return;
    }

    let active = true;

    getSupabaseClient()
      .auth.getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const session = data.session;
        if (!session) {
          router.replace("/login");
          return;
        }

        try {
          const [userProfile, docList] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchDocuments(session.access_token),
          ]);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
          setDocuments(docList.items);
          setLoading(false);
        } catch (error) {
          if (!active) return;
          if (error instanceof ApiError && error.status === 403) {
            router.replace("/onboarding");
            return;
          }
          if (error instanceof ApiError && error.status === 401) {
            await getSupabaseClient().auth.signOut();
            router.replace("/login");
            return;
          }
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Failed to load Document Vault."
          );
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          router.replace("/login");
        }
      });

    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = async () => {
    await getSupabaseClient().auth.signOut();
    router.replace("/login");
  };

  const canModify = profile?.role === "admin" || profile?.role === "analyst";

  const handleUpload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken || !selectedFile) return;

    setUploading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const created = await uploadDocument(accessToken, selectedFile);
      setDocuments((prev) => [created, ...prev]);
      setSuccessMessage(
        `Uploaded "${created.filename}" (${created.chunk_count} chunks indexed in pgvector).`
      );
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Document upload failed."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleFilterSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!accessToken) return;
    setFiltering(true);
    setErrorMessage(null);

    try {
      const docList = await fetchDocuments(accessToken, filenameFilter);
      setDocuments(docList.items);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to filter documents."
      );
    } finally {
      setFiltering(false);
    }
  };

  const handleClearFilter = async () => {
    if (!accessToken) return;
    setFilenameFilter("");
    setFiltering(true);
    setErrorMessage(null);

    try {
      const docList = await fetchDocuments(accessToken);
      setDocuments(docList.items);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to load documents."
      );
    } finally {
      setFiltering(false);
    }
  };

  const handleSemanticSearch = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (!accessToken || semanticQuery.trim().length < 2) return;

    setSearching(true);
    setErrorMessage(null);

    try {
      const response = await searchDocumentsSemantic(
        accessToken,
        semanticQuery.trim(),
        5
      );
      setSearchResults(response.results);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Semantic search failed."
      );
    } finally {
      setSearching(false);
    }
  };

  const handleViewChunks = async (docId: string) => {
    if (!accessToken) return;
    setLoadingDetail(true);
    setErrorMessage(null);

    try {
      const detail = await fetchDocumentDetail(accessToken, docId);
      setSelectedDoc(detail);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to load document chunks."
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    if (!accessToken) return;
    setDeletingId(doc.id);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      await deleteDocument(accessToken, doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      if (selectedDoc?.id === doc.id) {
        setSelectedDoc(null);
      }
      setSuccessMessage(`Deleted "${doc.filename}".`);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to delete document."
      );
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading Document Vault...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Document Vault
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload cybersecurity policies, procedures, and third-party agreements
            for page-level extraction and vector indexing.
          </p>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>{successMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Upload Panel */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <UploadCloud className="h-5 w-5 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Upload Document
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Accepted formats: PDF, DOCX, TXT (max 10 MB). Stored privately per
              organisation.
            </p>

            {canModify ? (
              <form
                onSubmit={(e) => void handleUpload(e)}
                className="mt-4 space-y-4"
              >
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={(e) =>
                      setSelectedFile(e.target.files?.[0] ?? null)
                    }
                    className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-slate-800"
                  />
                  {selectedFile && (
                    <p className="mt-2 text-xs text-slate-700">
                      Selected:{" "}
                      <span className="font-medium">{selectedFile.name}</span> (
                      {formatBytes(selectedFile.size)})
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!selectedFile || uploading}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {uploading ? "Extracting & Embedding..." : "Upload & Index"}
                </button>
              </form>
            ) : (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Your role is{" "}
                <span className="font-semibold uppercase">{profile?.role}</span>
                . Viewers have read-only access and can browse or search
                documents, while admins and analysts can upload or delete files.
              </div>
            )}
          </section>

          {/* Semantic Search Panel */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Semantic Document Search
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Find relevant policy clauses using{" "}
              <code className="font-mono">pgvector</code> similarity across your
              organisation&apos;s documents.
            </p>

            <form
              onSubmit={(e) => void handleSemanticSearch(e)}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                minLength={2}
                required
                value={semanticQuery}
                onChange={(e) => setSemanticQuery(e.target.value)}
                placeholder="e.g. MFA requirements for privileged accounts"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <button
                type="submit"
                disabled={searching || semanticQuery.trim().length < 2}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Search
              </button>
            </form>

            {searchResults !== null && (
              <div className="mt-4 max-h-60 space-y-2.5 overflow-y-auto pr-1">
                {searchResults.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No matching sections found. Upload a document first or try a
                    different query.
                  </p>
                ) : (
                  searchResults.map((hit) => (
                    <div
                      key={hit.chunk_id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {hit.filename}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {hit.page_number !== null && (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              Page {hit.page_number}
                            </span>
                          )}
                          {hit.section_heading && (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                              {hit.section_heading}
                            </span>
                          )}
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                            {Math.round(hit.similarity * 100)}% match
                          </span>
                        </div>
                      </div>
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                        {hit.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        </div>

        {/* Document Library Table */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Uploaded Documents ({documents.length})
              </h2>
              <p className="text-xs text-slate-500">
                Strictly isolated to {profile?.organisation_name}.
              </p>
            </div>

            <form
              onSubmit={(e) => void handleFilterSubmit(e)}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={filenameFilter}
                onChange={(e) => setFilenameFilter(e.target.value)}
                placeholder="Filter by filename..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
              <button
                type="submit"
                disabled={filtering}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Filter
              </button>
              {filenameFilter && (
                <button
                  type="button"
                  onClick={() => void handleClearFilter()}
                  className="rounded-lg px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
            </form>
          </div>

          {documents.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-200 py-10 text-center">
              <FileText className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No documents found
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Upload a PDF, DOCX, or TXT policy above to get started.
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-4">Filename</th>
                    <th className="py-3 pr-4">Type</th>
                    <th className="py-3 pr-4">Size</th>
                    <th className="py-3 pr-4">Pages</th>
                    <th className="py-3 pr-4">Chunks</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-4">Uploaded</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {documents.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {doc.filename}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] uppercase text-slate-700">
                          {doc.file_type}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {formatBytes(doc.file_size_bytes)}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {doc.page_count ?? "—"}
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {doc.chunk_count}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {doc.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-500">
                        {new Date(doc.created_at).toLocaleDateString()}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleViewChunks(doc.id)}
                            disabled={loadingDetail}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3 w-3" />
                            Chunks
                          </button>
                          {canModify && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(doc)}
                              disabled={deletingId === doc.id}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              {deletingId === doc.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Extracted Chunks Inspector */}
        {selectedDoc && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Extracted Chunks — {selectedDoc.filename}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  SHA-256:{" "}
                  <code className="font-mono">
                    {selectedDoc.sha256_hash.slice(0, 16)}...
                  </code>{" "}
                  · {selectedDoc.chunks.length} chunks
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDoc(null)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" />
                Close
              </button>
            </div>

            <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
              {selectedDoc.chunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">
                      Chunk #{chunk.chunk_index + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      {chunk.page_number !== null && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-700">
                          Page {chunk.page_number}
                        </span>
                      )}
                      {chunk.section_heading && (
                        <span className="rounded bg-slate-200 px-2 py-0.5 font-medium text-slate-700">
                          {chunk.section_heading}
                        </span>
                      )}
                      <span>{chunk.char_count} chars</span>
                    </div>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {chunk.content}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
