"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  FileText,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Send,
  Trash2,
} from "lucide-react";

import { AppNavbar } from "@/components/AppNavbar";
import {
  ApiError,
  askAssistant,
  deleteConversation,
  fetchConversationDetail,
  fetchConversations,
  fetchDocuments,
  fetchMyProfile,
} from "@/lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type {
  ConversationMessage,
  ConversationSummary,
  DocumentItem,
  UserProfile,
} from "@/types/api";

const STARTER_PROMPTS = [
  "What is the minimum password length and MFA requirement?",
  "What are the rules for compromised or reused passwords?",
  "What is our company travel and hotel reimbursement limit?",
];

export default function AssistantPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);

  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState<string>("New Conversation");
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loadingConv, setLoadingConv] = useState(false);

  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
          const [userProfile, convList, docList] = await Promise.all([
            fetchMyProfile(session.access_token),
            fetchConversations(session.access_token),
            fetchDocuments(session.access_token),
          ]);
          if (!active) return;
          setAccessToken(session.access_token);
          setProfile(userProfile);
          setConversations(convList.items);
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
              : "Failed to load AI Document Assistant."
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

  const handleNewChat = () => {
    setActiveConvId(null);
    setActiveTitle("New Conversation");
    setMessages([]);
    setErrorMessage(null);
  };

  const handleSelectConversation = async (convId: string) => {
    if (!accessToken) return;
    setLoadingConv(true);
    setErrorMessage(null);

    try {
      const detail = await fetchConversationDetail(accessToken, convId);
      setActiveConvId(detail.id);
      setActiveTitle(detail.title);
      setMessages(detail.messages);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Failed to load conversation history."
      );
    } finally {
      setLoadingConv(false);
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    if (!accessToken) return;
    setDeletingConvId(convId);
    setErrorMessage(null);

    try {
      await deleteConversation(accessToken, convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewChat();
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to delete conversation."
      );
    } finally {
      setDeletingConvId(null);
    }
  };

  const toggleDocumentScope = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
    );
  };

  const submitQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!accessToken || trimmed.length < 2 || asking) return;

    setAsking(true);
    setErrorMessage(null);

    try {
      const response = await askAssistant(accessToken, {
        question: trimmed,
        conversation_id: activeConvId ?? undefined,
        document_ids: selectedDocIds.length > 0 ? selectedDocIds : undefined,
        top_k: 6,
      });

      setActiveConvId(response.conversation_id);
      setActiveTitle(response.title);
      setMessages((prev) => [
        ...prev,
        response.user_message,
        response.assistant_message,
      ]);
      setQuestion("");

      const convList = await fetchConversations(accessToken);
      setConversations(convList.items);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to ask AI Assistant."
      );
    } finally {
      setAsking(false);
    }
  };

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitQuestion(question);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading AI Document Assistant...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNavbar profile={profile} onSignOut={handleSignOut} />

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              AI Document Assistant
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Ask questions grounded strictly in your organisation&apos;s
              uploaded policies with traceable citations.
            </p>
          </div>
          <Link
            href="/documents"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" />
            Manage Documents ({documents.length})
          </Link>
        </div>

        {errorMessage && (
          <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Sidebar: Conversations & Document Scope */}
          <aside className="space-y-6 lg:col-span-4">
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Conversations
                </h2>
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  New Chat
                </button>
              </div>

              <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                {conversations.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-500">
                    No saved conversations yet.
                  </p>
                ) : (
                  conversations.map((conv) => {
                    const isSelected = conv.id === activeConvId;
                    return (
                      <div
                        key={conv.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                          isSelected
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void handleSelectConversation(conv.id)}
                          className="flex-1 truncate text-left font-medium"
                          title={conv.title}
                        >
                          {conv.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteConversation(conv.id)}
                          disabled={deletingConvId === conv.id}
                          aria-label={`Delete ${conv.title}`}
                          className={`rounded p-1 transition ${
                            isSelected
                              ? "text-slate-300 hover:text-white"
                              : "text-slate-400 hover:text-rose-600"
                          }`}
                        >
                          {deletingConvId === conv.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Document Scope
                </h2>
                {selectedDocIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedDocIds([])}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    Reset (All)
                  </button>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {selectedDocIds.length === 0
                  ? "Searching across all uploaded documents."
                  : `Scoped to ${selectedDocIds.length} selected document(s).`}
              </p>

              <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                {documents.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No documents uploaded yet.{" "}
                    <Link
                      href="/documents"
                      className="font-medium text-slate-900 underline"
                    >
                      Upload one first
                    </Link>
                    .
                  </p>
                ) : (
                  documents.map((doc) => (
                    <label
                      key={doc.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={selectedDocIds.includes(doc.id)}
                        onChange={() => toggleDocumentScope(doc.id)}
                        className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      />
                      <span className="flex-1 truncate font-medium">
                        {doc.filename}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600">
                        {doc.file_type}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </section>
          </aside>

          {/* Main Chat Workspace */}
          <section className="flex min-h-[540px] flex-col rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <MessageSquareText className="h-4 w-4 text-slate-700" />
                <h2 className="text-sm font-semibold text-slate-900">
                  {activeTitle}
                </h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Grounded RAG · Gemini
              </span>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {loadingConv ? (
                <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading messages...
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-slate-900">
                    Ask a question about your policies
                  </h3>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                    Answers are grounded in your uploaded documents with page or
                    section citations. If information is missing, RiskLens will
                    state that instead of guessing.
                  </p>

                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void submitQuestion(prompt)}
                        disabled={asking || documents.length === 0}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === "user"
                          ? "bg-slate-900 text-white"
                          : "border border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    >
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>

                    {msg.role === "assistant" && msg.citations.length > 0 && (
                      <div className="mt-2.5 w-full max-w-[88%] space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          Sources ({msg.citations.length})
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {msg.citations.map((cite) => (
                            <div
                              key={cite.chunk_id}
                              className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="truncate font-semibold text-slate-900">
                                  {cite.filename}
                                </span>
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                  {Math.round(cite.similarity * 100)}%
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {cite.page_number !== null && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                    Page {cite.page_number}
                                  </span>
                                )}
                                {cite.section_heading && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                                    {cite.section_heading}
                                  </span>
                                )}
                              </div>
                              <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-slate-600">
                                {cite.excerpt}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}

              {asking && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Retrieving excerpts and generating grounded answer...
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => void handleFormSubmit(e)}
              className="border-t border-slate-200 p-4"
            >
              <div className="flex gap-2">
                <input
                  type="text"
                  minLength={2}
                  maxLength={2000}
                  required
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder={
                    documents.length === 0
                      ? "Upload a document in Document Vault first..."
                      : "Ask a question about your uploaded policies..."
                  }
                  disabled={asking || documents.length === 0}
                  className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={
                    asking ||
                    documents.length === 0 ||
                    question.trim().length < 2
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {asking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  Ask
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
