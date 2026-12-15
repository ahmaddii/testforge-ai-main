import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Bug,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FlaskConical,
  FolderKanban,
  Globe,
  Layers,
  LoaderCircle,
  Maximize2,
  Paperclip,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { API_BASE, api, getHeaders } from "@/lib/api";
import { useApp } from "@/lib/store";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import GrayAgent from "./Gray-agent";

export const Route = createFileRoute("/app/specy")({
  component: SpecyPage,
});

export type SpecySource = {
  id: string;
  title: string;
  source_type:
    | "requirement"
    | "test_case"
    | "bdd_scenario"
    | "test_plan"
    | "defect"
    | "execution_run"
    | string;
  similarity: number;
  project_id?: string | null;
  snippet?: string;
};

type LiveInspectionMeta = {
  url: string;
  status: number | null;
  loadTimeMs: number;
  consoleErrorsCount: number;
  failedRequestsCount: number;
  inputsCount: number;
  buttonsCount: number;
  screenshot_url?: string;
};

type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: SpecySource[];
  model_used?: string | null;
  isError?: boolean;
  rawInput?: string;
  execution_run?: any;
  screenshot_url?: string | null;
  live_inspection?: LiveInspectionMeta | null;
  suggested_actions?: Array<{ label: string; prompt: string }>;
};

function resolveAssetUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith("data:")) return rawUrl;
  const apiOrigin = API_BASE.replace(/\/api\/?$/, "");
  return rawUrl.startsWith("/") ? `${apiOrigin}${rawUrl}` : `${apiOrigin}/${rawUrl}`;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {renderInlineMarkdown(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-white/[0.08] border border-white/10 font-mono text-[12px] text-amber-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, href] = linkMatch;
      const isInternal = href.startsWith("/");
      if (isInternal) {
        return (
          <Link
            key={idx}
            to={href as any}
            className="text-emerald-400 hover:text-emerald-300 underline underline-offset-4 font-medium transition-colors"
          >
            {label}
          </Link>
        );
      }
      return (
        <a
          key={idx}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300 underline underline-offset-4 font-medium transition-colors"
        >
          {label}
        </a>
      );
    }

    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const isGherkin = lang.toLowerCase() === "gherkin" || /^\s*Feature:/m.test(code);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast.success("Code copied");
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#0d0c08] overflow-hidden my-2">
      <div className="flex items-center justify-between px-3 py-1.5 bg-white/[0.03] border-b border-white/[0.06] text-[11px] text-zinc-400">
        <span className="font-mono uppercase tracking-wider">{lang || (isGherkin ? "gherkin" : "code")}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs font-mono leading-relaxed text-zinc-200">
        {isGherkin
          ? code.split("\n").map((line, i) => {
              const trimmed = line.trim();
              let cls = "text-zinc-200";
              if (trimmed.startsWith("Feature:")) cls = "text-amber-300 font-semibold";
              else if (trimmed.startsWith("Scenario")) cls = "text-sky-300 font-semibold";
              else if (/^(Given|When|Then|And|But)\b/.test(trimmed)) cls = "text-emerald-300";
              return (
                <div key={i} className={cls}>
                  {line || " "}
                </div>
              );
            })
          : code}
      </pre>
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  const blocks: ReactNode[] = [];
  const lines = content.split("\n");
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(<CodeBlockCard key={blockKey++} lang={lang} code={codeLines.join("\n")} />);
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={blockKey++} className="border-white/[0.08] my-3" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls =
        level === 1
          ? "text-lg font-bold text-white mt-3 mb-1"
          : level === 2
          ? "text-base font-bold text-white mt-3 mb-1"
          : level === 3
          ? "text-sm font-bold text-white mt-2.5 mb-1"
          : "text-xs font-bold uppercase tracking-wider text-zinc-300 mt-2 mb-1";
      blocks.push(
        <div key={blockKey++} className={cls}>
          {renderInlineMarkdown(text)}
        </div>,
      );
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.startsWith("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim())) {
      const parseRow = (rowStr: string) =>
        rowStr
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(parseRow(lines[i]));
        i++;
      }

      blocks.push(
        <div key={blockKey++} className="overflow-x-auto rounded-xl border border-white/10 my-2">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-white/[0.04] border-b border-white/10 text-zinc-300">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {renderInlineMarkdown(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-white/[0.02]">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-zinc-300 align-top">
                      {renderInlineMarkdown(row[cIdx] || "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={blockKey++} className="list-disc pl-5 space-y-1.5 text-zinc-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={blockKey++} className="list-decimal pl-5 space-y-1.5 text-zinc-200">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInlineMarkdown(item)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (consume consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith("#") &&
      !/^[-*_]{3,}$/.test(lines[i].trim()) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !(lines[i].trim().startsWith("|") && i + 1 < lines.length && /^\|?[\s:-]+\|/.test(lines[i + 1].trim()))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p key={blockKey++} className="text-zinc-200 leading-relaxed whitespace-pre-wrap">
        {renderInlineMarkdown(paraLines.join("\n"))}
      </p>,
    );
  }

  return <div className="space-y-2.5">{blocks}</div>;
}

function getSourceConfig(sourceType: string) {
  switch (sourceType) {
    case "requirement":
      return {
        label: "Requirement",
        icon: FileText,
        href: "/app/requirements" as const,
      };
    case "test_case":
      return {
        label: "Test Case",
        icon: FlaskConical,
        href: "/app/test-cases" as const,
      };
    case "bdd_scenario":
      return {
        label: "BDD Scenario",
        icon: BookOpen,
        href: "/app/bdd-scenarios" as const,
      };
    case "test_plan":
      return {
        label: "Test Plan",
        icon: Layers,
        href: "/app/test-plans" as const,
      };
    case "defect":
      return {
        label: "Defect",
        icon: Bug,
        href: "/app/defects" as const,
      };
    case "execution_run":
      return {
        label: "Execution Run",
        icon: Play,
        href: "/app/executed-tests" as const,
      };
    default:
      return {
        label: sourceType,
        icon: ShieldCheck,
        href: "/app/specy" as const,
      };
  }
}

function SpecyPage() {
  const navigate = useNavigate();
  const projects = useApp((s) => s.projects);
  const requirements = useApp((s) => s.requirements);
  const testCases = useApp((s) => s.testCases);
  const bddScenarios = useApp((s) => s.bddScenarios);
  const testPlans = useApp((s) => s.testPlans);
  const defects = useApp((s) => s.defects);
  const executionRuns = useApp((s) => s.executionRuns);
  const environments = useApp((s) => s.environments);

  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [input, setInput] = useState("");
  const [inputFocused, setInputFocused] = useState(false);
  const [conversationId, setConversationId] = useState<string>(() => {
    if (typeof window === "undefined") return `specy-${Date.now()}`;
    const saved = localStorage.getItem("specy_active_conversation_id");
    if (saved) return saved;
    const fresh = `specy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    localStorage.setItem("specy_active_conversation_id", fresh);
    return fresh;
  });
  const [messages, setMessages] = useState<Message[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("specy_active_messages");
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const [streamingReply, setStreamingReply] = useState<string>("");
  const [executionProgress, setExecutionProgress] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedSources, setExpandedSources] = useState<Record<number, boolean>>({});

  // Tools drawer & modals
  const [toolsOpen, setToolsOpen] = useState(true);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [showAttachModal, setShowAttachModal] = useState(false);
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [qaTools, setQaTools] = useState({
    playwrightRunner: true,
    defectInvestigator: true,
    ragGrounding: true,
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-select single project cleanly without touching any old chat sessions
  useEffect(() => {
    if (selectedProjectId === "all" && projects.length === 1) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingReply, executionProgress, loading]);

  // Persist active conversation memory across route changes and page reloads
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("specy_active_conversation_id", conversationId);
      localStorage.setItem("specy_active_messages", JSON.stringify(messages.slice(-40)));
    } catch {}
  }, [conversationId, messages]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId],
  );

  const projectEnvironments = useMemo(() => {
    if (!selectedProjectId || selectedProjectId === "all") return environments;
    const filtered = environments.filter((e) => e.project_id === selectedProjectId);
    return filtered.length > 0 ? filtered : environments;
  }, [environments, selectedProjectId]);

  const primaryCarouselActions = useMemo(
    () => [
      {
        title: "Run Automated Suite",
        description: "Execute test cases live via real Playwright Chromium & record evidence",
        prompt: selectedProject
          ? `Run all test cases for ${selectedProject.name}`
          : "Run all test cases for the current project",
        icon: Play,
        action: "send" as const,
      },
      {
        title: "Inspect Live Website URL",
        description: "Launch browser, check console/network errors, DOM & Gemini Vision audit",
        prompt: "",
        icon: Globe,
        action: "open_url_modal" as const,
      },
      {
        title: "Investigate Failures Forensically",
        description: "Trace failed Playwright steps, screenshots & root causes across runs",
        prompt: "Why did my recent tests fail? Investigate the saved evidence and root causes.",
        icon: Bug,
        action: "send" as const,
      },
    ],
    [selectedProject],
  );

  const sidebarQuickActions = useMemo(
    () => [
      {
        title: "AI Test Review & Quality Audit",
        description: "Detect duplicates, coverage gaps & optimization suggestions",
        prompt: selectedProject
          ? `Review test cases for ${selectedProject.name} for duplicates, quality issues, and missing scenarios`
          : "Review my test cases for duplicates, quality issues, and missing scenarios",
        icon: Sparkles,
        action: "send" as const,
      },
      {
        title: "Generate BDD Gherkin Scenarios",
        description: "Synthesize & save Given/When/Then scenarios into BDD repo",
        prompt: selectedProject
          ? `Generate BDD Gherkin scenarios for ${selectedProject.name}`
          : "Generate BDD Gherkin scenarios for the current project's requirements",
        icon: BookOpen,
        action: "send" as const,
      },
      {
        title: "Log Defect Autonomously",
        description: "Create & auto-link a tracked defect from chat",
        prompt: "Log a high severity defect: ",
        icon: ShieldAlert,
        action: "prefill" as const,
      },
    ],
    [selectedProject],
  );

  function handleStarterAction(item: {
    action: "send" | "open_url_modal" | "prefill";
    prompt: string;
  }) {
    if (item.action === "open_url_modal") {
      setShowUrlModal(true);
    } else if (item.action === "prefill") {
      setInput(item.prompt);
      textareaRef.current?.focus();
    } else {
      void sendMessage(item.prompt);
    }
  }

  function resetSession() {
    const freshId = `specy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setConversationId(freshId);
    setMessages([]);
    setStreamingReply("");
    setInput("");
    setExecutionProgress(null);
    if (typeof window !== "undefined") {
      localStorage.setItem("specy_active_conversation_id", freshId);
      localStorage.removeItem("specy_active_messages");
    }
    textareaRef.current?.focus();
  }

  function toggleSources(idx: number) {
    setExpandedSources((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  }

  async function handleSync() {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const payload = {
        project_id: selectedProjectId === "all" ? null : selectedProjectId,
      };
      const res: any = await api.post("/specy-rag/sync", payload);
      const stats = res?.stats;
      const count = (stats?.inserted ?? 0) + (stats?.updated ?? 0);
      toast.success(
        res?.message ||
          `Knowledge base synchronized (${count} records indexed, ${stats?.unchanged ?? 0} unchanged).`,
      );
    } catch (err: any) {
      console.error("Knowledge base sync error:", err);
      toast.error(
        err?.response?.data?.error ||
          err?.message ||
          "Failed to synchronize knowledge base.",
      );
    } finally {
      setIsSyncing(false);
    }
  }

  async function sendMessage(text = input) {
    const message = text.trim();
    if (!message || loading) return;

    const historySnapshot = messages.slice(-20).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg: Message = { role: "user", content: message };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput("");
    setLoading(true);
    setStreamingReply("");
    setExecutionProgress("Connecting to Specy autonomous agent…");

    try {
      const payload: Record<string, any> = {
        message,
        conversation_id: conversationId,
        history: historySnapshot,
        qa_tools: {
          playwright_runner: qaTools.playwrightRunner,
          defect_investigator: qaTools.defectInvestigator,
          rag_grounding: qaTools.ragGrounding,
        },
      };
      if (selectedProjectId && selectedProjectId !== "all") {
        payload.project_id = selectedProjectId;
      }

      const headers = await getHeaders();
      const response = await fetch(`${API_BASE}/specy-agent/chat?stream=true`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        throw new Error(errorBody?.error || `Specy request failed (${response.status}).`);
      }

      let result: any = null;
      const contentType = response.headers.get("content-type") || "";

      if (contentType.includes("text/event-stream")) {
        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        if (reader) {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });

            const blocks = buffer.split("\n\n");
            buffer = blocks.pop() || "";

            for (const block of blocks) {
              const dataLine = block.split("\n").find((l) => l.startsWith("data: "));
              if (!dataLine) continue;
              const event = JSON.parse(dataLine.slice(6));
              if (
                event.type === "init" ||
                event.type === "progress" ||
                event.type === "step" ||
                event.type === "case_start" ||
                event.type === "case_complete"
              ) {
                setExecutionProgress(event.message);
              } else if (event.type === "token" && typeof event.delta === "string") {
                setStreamingReply((prev) => prev + event.delta);
                setExecutionProgress(null);
              } else if (event.type === "complete") {
                result = event;
                setStreamingReply("");
              } else if (event.type === "error") {
                throw new Error(event.error || "Specy could not complete this action.");
              }
            }
          }
        }
        if (!result) {
          throw new Error("Specy response stream ended before completion.");
        }
      } else {
        result = await response.json().catch(() => null);
      }

      const reply =
        result?.reply ??
        result?.text ??
        result?.message ??
        "The agent returned no response.";

      const assistantMsg: Message = {
        role: "assistant",
        content: String(reply),
        sources: Array.isArray(result?.sources) ? result.sources : [],
        model_used: result?.model_used || null,
        execution_run: result?.execution_run || null,
        screenshot_url: result?.screenshot_url || result?.live_inspection?.screenshot_url || null,
        live_inspection: result?.live_inspection || null,
        suggested_actions: Array.isArray(result?.suggested_actions) ? result.suggested_actions : [],
      };

      setMessages([...newMessages, assistantMsg]);

      if (result?.execution_run || result?.workspace_mutated) {
        useApp.getState().fetchData();
      }
    } catch (error: any) {
      const detail =
        error?.response?.data?.error ||
        error?.message ||
        "Unknown connection error";

      const errorMsg: Message = {
        role: "assistant",
        content: `### Action Could Not Complete\n\n${detail}`,
        isError: true,
        rawInput: message,
      };
      setMessages([...newMessages, errorMsg]);
    } finally {
      setLoading(false);
      setStreamingReply("");
      setExecutionProgress(null);
    }
  }

  function handleAttachFile(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const snippet = text.slice(0, 2500);
      setInput((prev) =>
        `${prev ? `${prev}\n\n` : ""}[Attached artifact: ${file.name}]\n\`\`\`\n${snippet}\n\`\`\``,
      );
      setShowAttachModal(false);
      toast.success(`Attached "${file.name}" into your prompt`);
      setTimeout(() => textareaRef.current?.focus(), 80);
    };
    reader.readAsText(file);
  }

  function copyText(text: string, idx: number) {
    navigator.clipboard.writeText(text);
    setCopiedIndex(idx);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopiedIndex(null), 2000);
  }

  function downloadMarkdown(filename: string, body: string) {
    const blob = new Blob([body], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filename}`);
  }

  function exportFullTranscript() {
    if (messages.length === 0) return;
    const header = `# Specy Autonomous QA Report\n**Project:** ${selectedProject?.name || "All Accessible Projects"}\n**Exported:** ${new Date().toLocaleString()}\n\n---\n\n`;
    const body = messages
      .map((m) => `### ${m.role === "user" ? "User" : "Specy AI Agent"}\n\n${m.content}`)
      .join("\n\n---\n\n");
    downloadMarkdown(`specy-qa-session-${Date.now()}.md`, `${header}${body}`);
  }

  return (
    <div className="w-screen h-screen flex overflow-hidden bg-[#14120B] text-zinc-100 font-sans">
      {/* FULL-BLEED AUTONOMOUS AGENT CANVAS (Recent Chats sidebar removed) */}
      <main className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden bg-[#14120B]">
        {/* Clean Studio Top Bar */}
        <header className="h-14 flex items-center justify-between px-4 sm:px-6 border-b border-white/[0.06] bg-[#14120B]/95 backdrop-blur-md z-10 shrink-0">
          {/* Left: Brand + Project Selector + Status */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-800/90 border border-white/10 flex items-center justify-center">
                <GrayAgent size={20} color="#71717a" eyeColor="#ffffff" active={loading} />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm tracking-tight text-white">Specy</span>
                <span className="hidden md:inline-flex text-[10px] font-medium px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-300 border border-purple-500/30">
                  Autonomous QA RAG
                </span>
              </div>
            </div>

            <div className="h-4 w-px bg-white/10 hidden sm:block" />

            <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
              <SelectTrigger className="h-8 border-white/10 bg-[#1A1810] px-2.5 text-xs text-zinc-200 hover:text-white rounded-xl focus:ring-0 focus:ring-offset-0 gap-2 max-w-[210px]">
                <FolderKanban className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <SelectValue placeholder="Select Project" />
              </SelectTrigger>
              <SelectContent className="bg-[#1A1810] border-white/10 text-zinc-200 rounded-xl">
                <SelectItem value="all">All Accessible Projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <span className="hidden lg:inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] text-zinc-300 bg-white/[0.04] border border-white/[0.07]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {qaTools.playwrightRunner ? "Playwright & RAG Ready" : "Playwright Off"}
            </span>
          </div>

          {/* Right: Session & Tool Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={exportFullTranscript}
                  title="Export full session QA report (.md)"
                  className="h-8 gap-1.5 rounded-xl border-white/10 bg-zinc-900/60 text-xs text-zinc-300 hover:text-white hover:bg-white/10 shadow-none px-2.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetSession}
                  className="h-8 gap-1.5 rounded-xl border-white/10 bg-zinc-900/60 text-xs text-zinc-300 hover:text-white hover:bg-white/10 shadow-none px-2.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Clear</span>
                </Button>
              </>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleSync}
              disabled={isSyncing}
              className="h-8 gap-1.5 rounded-xl border-white/10 bg-zinc-900/60 text-xs text-zinc-300 hover:text-white hover:bg-white/10 shadow-none px-2.5"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-zinc-400 ${isSyncing ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">{isSyncing ? "Syncing..." : "Sync RAG"}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setToolsOpen(!toolsOpen)}
              title="QA Tools & Workspace Context"
              className={`h-8 w-8 p-0 rounded-xl border-white/10 bg-zinc-900/60 shadow-none transition-colors ${
                toolsOpen
                  ? "bg-zinc-800 text-white border-zinc-600"
                  : "text-zinc-400 hover:text-white hover:bg-white/10"
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </Button>

            <Link
              to="/app"
              className="flex items-center gap-1.5 h-8 px-3 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-semibold shadow-sm transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Workspace</span>
            </Link>
          </div>
        </header>

        {/* Scrollable Chat Stream / Welcome Studio */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 flex flex-col">
          {messages.length === 0 ? (
            <div className="w-full max-w-3xl mx-auto my-auto flex flex-col items-center py-2">
              <div className="mb-2.5 flex items-center justify-center" aria-label="Specy autonomous QA agent">
                <GrayAgent size={48} color="#71717a" eyeColor="#ffffff" active={inputFocused} />
              </div>

              <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight text-center">
                Specy Autonomous QA Agent
              </h1>

              <p className="text-xs text-zinc-400 text-center max-w-xl mt-1 leading-relaxed">
                Workspace-grounded RAG intelligence with real Playwright execution, live browser URL inspection, failure forensics, BDD generation, AI review, and defect logging.
              </p>

              {/* Live Workspace Context Pill Strip */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2.5">
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {projects.length} Project{projects.length === 1 ? "" : "s"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {requirements.length} Requirement{requirements.length === 1 ? "" : "s"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {testCases.length} Test Case{testCases.length === 1 ? "" : "s"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {bddScenarios.length} BDD Scenario{bddScenarios.length === 1 ? "" : "s"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {defects.length} Defect{defects.length === 1 ? "" : "s"}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] bg-white/[0.04] border border-white/[0.08] text-zinc-300">
                  {executionRuns.length} Run{executionRuns.length === 1 ? "" : "s"}
                </span>
              </div>

              {/* 3 Primary Action Cards in Landing-Style Soft-Shadow Marquee Carousel */}
              <div className="relative w-full max-w-2xl mt-5">
                <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-[#14120B] via-[#14120B]/80 to-transparent z-10" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-[#14120B] via-[#14120B]/80 to-transparent z-10" />
                <div
                  className="overflow-hidden py-1"
                  style={{
                    maskImage: "linear-gradient(to right, transparent, black 14%, black 86%, transparent)",
                    WebkitMaskImage: "linear-gradient(to right, transparent, black 14%, black 86%, transparent)",
                  }}
                >
                  <div
                    className="flex w-max animate-marquee"
                    style={{
                      animationDuration: "22s",
                      animationPlayState: carouselPaused ? "paused" : "running",
                    }}
                  >
                    {[...primaryCarouselActions, ...primaryCarouselActions].map((item, idx) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={loading}
                          onMouseEnter={() => setCarouselPaused(true)}
                          onMouseLeave={() => setCarouselPaused(false)}
                          onClick={() => handleStarterAction(item)}
                          className="w-[240px] shrink-0 mr-3 group rounded-xl border border-white/[0.08] bg-zinc-900/50 hover:bg-zinc-800/80 hover:border-zinc-500 hover:-translate-y-0.5 p-3 transition-all text-left cursor-pointer shadow-lg shadow-black/25"
                        >
                          <div className="flex items-center gap-2 mb-1">
                            <Icon className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors shrink-0" />
                            <span className="text-xs font-semibold text-zinc-200 group-hover:text-white transition-colors truncate">
                              {item.title}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-snug line-clamp-2">
                            {item.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Chat Conversation Stream */
            <div className="w-full max-w-3xl mx-auto space-y-6 pb-6 pt-2">
              {messages.map((msg, idx) => {
                const isUser = msg.role === "user";
                const resolvedScreenshot = resolveAssetUrl(
                  msg.screenshot_url || msg.live_inspection?.screenshot_url,
                );
                return (
                  <div
                    key={idx}
                    className={`flex gap-3.5 ${isUser ? "justify-end" : "justify-start"}`}
                  >
                    {!isUser && (
                      <div className="w-7 h-7 rounded-lg bg-zinc-800 border border-white/10 flex items-center justify-center shrink-0 mt-0.5">
                        <GrayAgent size={18} color="#71717a" eyeColor="#ffffff" />
                      </div>
                    )}

                    <div
                      className={`select-text text-sm leading-relaxed ${
                        isUser
                          ? "bg-zinc-800/80 border border-white/[0.08] text-zinc-100 rounded-2xl px-4 py-2.5 max-w-[85%]"
                          : msg.isError
                          ? "bg-rose-950/20 text-rose-200 border border-rose-500/20 rounded-2xl p-4 max-w-full w-full"
                          : "text-zinc-200 max-w-full flex-1 min-w-0"
                      }`}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <div className="space-y-3">
                          <div className="select-text text-sm leading-relaxed">
                            <MarkdownContent content={msg.content} />
                          </div>

                          {/* Live URL Inspection Screenshot + Telemetry Card */}
                          {(resolvedScreenshot || msg.live_inspection) && (
                            <div className="rounded-xl border border-white/10 bg-zinc-900/60 overflow-hidden">
                              {msg.live_inspection && (
                                <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 border-b border-white/[0.08] text-[11px] text-zinc-300 bg-white/[0.02]">
                                  <span className="font-semibold text-white">Live Chromium Snapshot</span>
                                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono">
                                    HTTP {msg.live_inspection.status ?? "—"}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono">
                                    {msg.live_inspection.loadTimeMs}ms
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded border font-mono ${
                                      msg.live_inspection.consoleErrorsCount > 0
                                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                        : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                    }`}
                                  >
                                    {msg.live_inspection.consoleErrorsCount} console err
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                                    {msg.live_inspection.inputsCount} inputs · {msg.live_inspection.buttonsCount} buttons
                                  </span>
                                </div>
                              )}
                              {resolvedScreenshot && (
                                <div className="relative group">
                                  <img
                                    src={resolvedScreenshot}
                                    alt="Live Playwright browser capture"
                                    onClick={() => setLightboxImageUrl(resolvedScreenshot)}
                                    className="w-full max-h-72 object-cover object-top cursor-zoom-in"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setLightboxImageUrl(resolvedScreenshot)}
                                    className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 text-[11px] text-white flex items-center gap-1 opacity-90 hover:opacity-100"
                                  >
                                    <Maximize2 className="w-3 h-3" /> Enlarge
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Execution Run Summary Card */}
                          {msg.execution_run && (
                            <div className="rounded-xl border border-white/10 bg-zinc-900/60 p-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`font-semibold ${
                                    (msg.execution_run.failed_count ?? msg.execution_run.failed ?? 0) > 0
                                      ? "text-rose-300"
                                      : "text-emerald-300"
                                  }`}
                                >
                                  Playwright Run{" "}
                                  {(msg.execution_run.failed_count ?? msg.execution_run.failed ?? 0) > 0
                                    ? "Finished with Failures"
                                    : "Passed"}
                                </span>
                                <Link
                                  to="/app/executed-tests"
                                  className="text-xs text-zinc-300 hover:text-white underline"
                                >
                                  View Executed Tests
                                </Link>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-4 text-[11px]">
                                <span className="text-emerald-400">
                                  Passed: {msg.execution_run.passed_count ?? msg.execution_run.passed ?? 0}
                                </span>
                                <span
                                  className={
                                    (msg.execution_run.failed_count ?? msg.execution_run.failed ?? 0) > 0
                                      ? "text-rose-400"
                                      : "text-zinc-500"
                                  }
                                >
                                  Failed: {msg.execution_run.failed_count ?? msg.execution_run.failed ?? 0}
                                </span>
                                <span>Blocked: {msg.execution_run.blocked ?? 0}</span>
                                <span>Duration: {msg.execution_run.duration ?? "—"}</span>
                              </div>
                            </div>
                          )}

                          {/* Grounded RAG Sources Accordion */}
                          {msg.sources && msg.sources.length > 0 && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => toggleSources(idx)}
                                className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                              >
                                <span className="font-medium">
                                  {msg.sources.length} Grounded Workspace Reference{msg.sources.length === 1 ? "" : "s"}
                                </span>
                                {expandedSources[idx] ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {expandedSources[idx] && (
                                <div className="mt-2 space-y-1.5">
                                  {msg.sources.map((src, sIdx) => {
                                    const cfg = getSourceConfig(src.source_type);
                                    const Icon = cfg.icon;
                                    return (
                                      <Link
                                        key={sIdx}
                                        to={cfg.href}
                                        className="block rounded-lg border border-white/[0.06] bg-zinc-900/40 p-2 text-xs transition-colors hover:border-emerald-500/30 hover:bg-zinc-900/80"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-1.5 font-medium text-zinc-300 truncate">
                                            <Icon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                            <span className="truncate">
                                              {cfg.label}: {src.title}
                                            </span>
                                          </div>
                                          <span className="text-[10px] text-zinc-500 font-mono shrink-0">
                                            {Math.round(src.similarity * 100)}%
                                          </span>
                                        </div>
                                        {src.snippet && (
                                          <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2">
                                            {src.snippet}
                                          </p>
                                        )}
                                      </Link>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Suggested Next Autonomous Action Chips */}
                          {msg.suggested_actions && msg.suggested_actions.length > 0 && !msg.isError && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {msg.suggested_actions.map((act, aIdx) => (
                                <button
                                  key={aIdx}
                                  type="button"
                                  disabled={loading}
                                  onClick={() => void sendMessage(act.prompt)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.04] hover:bg-white/10 hover:border-zinc-500 text-[11px] font-medium text-zinc-200 transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  <Sparkles className="w-3 h-3 text-purple-300 shrink-0" />
                                  <span>{act.label}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Footer Actions */}
                          <div className="flex items-center justify-between text-xs text-zinc-500 pt-1">
                            <span className="text-[11px]">
                              {msg.model_used ? `Engine: ${msg.model_used}` : "Specy Autonomous QA"}
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => downloadMarkdown(`specy-qa-report-${idx + 1}.md`, msg.content)}
                                className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 transition-colors"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>.md</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => copyText(msg.content, idx)}
                                className="flex items-center gap-1 text-zinc-400 hover:text-zinc-200 transition-colors"
                              >
                                {copiedIndex === idx ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedIndex === idx ? "Copied" : "Copy"}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Live Token-by-Token Streaming Assistant Message */}
              {loading && streamingReply && (
                <div className="flex justify-start">
                  <div className="w-full max-w-3xl">
                    <div className="space-y-3 rounded-2xl border border-emerald-500/20 bg-zinc-900/60 p-4 sm:p-5 text-sm text-zinc-200 shadow-lg shadow-black/20">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span>Specy · Streaming live</span>
                      </div>
                      <div className="space-y-1">
                        <MarkdownContent content={streamingReply} />
                        <span className="inline-block w-2 h-4 bg-emerald-400 animate-pulse align-middle rounded-sm" />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Real-time Streaming Progress Indicator */}
              {loading && !streamingReply && (
                <div className="flex items-start gap-3 rounded-xl border border-emerald-500/20 bg-zinc-900/70 p-3.5 text-xs text-zinc-300 max-w-xl shadow-lg shadow-black/20">
                  <div className="relative mt-0.5 shrink-0">
                    <LoaderCircle className="w-4 h-4 animate-spin text-emerald-400" />
                    <span className="absolute inset-0 rounded-full bg-emerald-400/20 animate-ping" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                      Specy Autonomous Agent
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-300">
                      {executionProgress || "Reasoning with live workspace context…"}
                    </p>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Bottom Composer */}
        <div className="px-4 pt-2 pb-3 bg-gradient-to-t from-[#14120B] via-[#14120B] to-transparent z-10 shrink-0">
          <div className="max-w-3xl mx-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="rounded-2xl border border-white/10 bg-[#1A1810] focus-within:border-zinc-500/60 shadow-xl transition-all p-2"
            >
              <textarea
                ref={textareaRef}
                value={input}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask Specy anything, inspect a URL, create a test plan, generate BDD/tests, log a defect, or run Playwright…"
                rows={1}
                disabled={loading}
                className="w-full min-h-[38px] max-h-36 resize-none bg-transparent px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none leading-relaxed"
              />

              <div className="flex items-center justify-between pt-1 px-1">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowAttachModal(true)}
                    title="Attach spec, log, or feature file"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors flex items-center gap-1 text-xs"
                  >
                    <Paperclip className="w-4 h-4" />
                    <span className="hidden sm:inline text-[11px]">Attach</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowUrlModal(true)}
                    title="Inspect live website URL with Playwright + Gemini Vision"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors flex items-center gap-1 text-xs"
                  >
                    <Globe className="w-4 h-4" />
                    <span className="hidden sm:inline text-[11px]">Inspect URL</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  aria-label="Send message"
                  className="w-8 h-8 rounded-full bg-white text-black hover:bg-zinc-200 disabled:opacity-20 disabled:hover:bg-white flex items-center justify-center transition-all cursor-pointer"
                >
                  {loading ? (
                    <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      {/* Right Slide-Over: QA Tools & RAG Context Drawer */}
      {toolsOpen && (
        <aside className="w-[300px] flex-shrink-0 bg-[#14120B] border-l border-white/[0.08] flex flex-col p-4 z-20 animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <h3 className="text-xs font-semibold text-zinc-200 tracking-tight uppercase">
              QA Tools & Context
            </h3>
            <button
              type="button"
              onClick={() => setToolsOpen(false)}
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto mt-4 space-y-5 pr-1">
            {/* Autonomous Quick Actions (moved from center hero) */}
            <div>
              <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                Autonomous Actions
              </div>
              <div className="space-y-2">
                {sidebarQuickActions.map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={loading}
                      onClick={() => handleStarterAction(item)}
                      className="w-full group rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] hover:border-zinc-600 p-2.5 transition-all text-left cursor-pointer disabled:opacity-40"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Icon className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition-colors shrink-0" />
                        <span className="text-xs font-semibold text-zinc-200 group-hover:text-white transition-colors truncate">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sync Knowledge Base Action */}
            <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              <div className="text-xs font-semibold text-zinc-200">
                pgvector Knowledge Base
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                Indexes requirements, test cases, plans, defects & runs into Supabase vectors.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleSync}
                disabled={isSyncing}
                className="w-full mt-2.5 h-8 text-xs font-medium rounded-lg border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 mr-1.5 text-zinc-400 ${
                    isSyncing ? "animate-spin" : ""
                  }`}
                />
                {isSyncing ? "Synchronizing..." : "Sync Knowledge Base"}
              </Button>
            </div>

            {/* Live Workspace Entities */}
            <div>
              <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                Live Workspace Context
              </div>
              <div className="space-y-1.5 text-xs text-zinc-300">
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>Requirements</span>
                  <span className="font-mono text-zinc-400">{requirements.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>Test Cases</span>
                  <span className="font-mono text-zinc-400">{testCases.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>BDD Scenarios</span>
                  <span className="font-mono text-zinc-400">{bddScenarios.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>Test Plans</span>
                  <span className="font-mono text-zinc-400">{testPlans.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>Defects</span>
                  <span className="font-mono text-zinc-400">{defects.length}</span>
                </div>
                <div className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
                  <span>Execution Runs</span>
                  <span className="font-mono text-zinc-400">{executionRuns.length}</span>
                </div>
              </div>
            </div>

            {/* Active Engines Switches */}
            <div>
              <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider mb-2">
                Active Engines
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2 rounded-lg hover:bg-white/[0.02]">
                  <div>
                    <div className="font-medium text-zinc-200">Playwright Runner</div>
                    <div className="text-[10px] text-zinc-500">Live browser & URL audit</div>
                  </div>
                  <Switch
                    checked={qaTools.playwrightRunner}
                    onCheckedChange={(checked) =>
                      setQaTools((s) => ({ ...s, playwrightRunner: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between p-2 rounded-lg hover:bg-white/[0.02]">
                  <div>
                    <div className="font-medium text-zinc-200">Defect Investigator</div>
                    <div className="text-[10px] text-zinc-500">Multimodal forensic triage</div>
                  </div>
                  <Switch
                    checked={qaTools.defectInvestigator}
                    onCheckedChange={(checked) =>
                      setQaTools((s) => ({ ...s, defectInvestigator: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between p-2 rounded-lg hover:bg-white/[0.02]">
                  <div>
                    <div className="font-medium text-zinc-200">RAG Grounding</div>
                    <div className="text-[10px] text-zinc-500">Hybrid pgvector + workspace</div>
                  </div>
                  <Switch
                    checked={qaTools.ragGrounding}
                    onCheckedChange={(checked) =>
                      setQaTools((s) => ({ ...s, ragGrounding: checked }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.08]">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate({ to: "/app" })}
                className="w-full h-8 text-xs rounded-lg border-white/10 bg-white/5 hover:bg-white/10 text-zinc-200"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" /> Return to Workspace
              </Button>
            </div>
          </div>
        </aside>
      )}

      {/* Attach File Modal */}
      <Dialog open={showAttachModal} onOpenChange={setShowAttachModal}>
        <DialogContent className="bg-[#1A1810] border-white/10 text-zinc-200 rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Attach QA Artifact or Context
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              Load test specs, logs, `.feature` files, or JSON payloads into your Specy prompt.
            </DialogDescription>
          </DialogHeader>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.json,.csv,.ts,.js,.tsx,.jsx,.feature,.log,.yaml,.yml"
            className="hidden"
            onChange={(e) => handleAttachFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-7 border-2 border-dashed border-white/10 rounded-xl text-center hover:border-zinc-500 transition-colors cursor-pointer"
          >
            <UploadCloud className="w-7 h-7 text-zinc-400 mx-auto" />
            <div className="text-xs font-medium text-zinc-200 mt-2">
              Click to select a file from your computer
            </div>
            <p className="text-[10px] text-zinc-500 mt-0.5">
              Supports .feature, .txt, .md, .ts, .js, .json, .csv, .log
            </p>
          </button>
        </DialogContent>
      </Dialog>

      {/* Live Target URL Inspector Modal */}
      <Dialog open={showUrlModal} onOpenChange={setShowUrlModal}>
        <DialogContent className="bg-[#1A1810] border-white/10 text-zinc-200 rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Live Browser & URL QA Inspector
            </DialogTitle>
            <DialogDescription className="text-xs text-zinc-400">
              Specy will launch headless Playwright Chromium to visit the URL, inspect interactive forms, console/network errors, and capture a screenshot for Gemini Vision analysis.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="http://localhost:8081 or https://your-app.com"
              className="w-full px-3 py-2 text-xs rounded-xl bg-white/5 border border-white/10 text-white outline-none focus:border-zinc-500"
            />
            {projectEnvironments.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                  Configured Environments
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {projectEnvironments.slice(0, 4).map((env) => (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => setUrlInput(env.url)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-zinc-300 truncate max-w-full"
                    >
                      {env.name}: {env.url}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <Button
            disabled={!urlInput.trim()}
            onClick={() => {
              const target = urlInput.trim();
              if (!target) return;
              setShowUrlModal(false);
              setUrlInput("");
              void sendMessage(
                `Inspect ${target} for UI issues, interactive forms/buttons, console or network errors, and recommend Playwright test cases.`,
              );
            }}
            className="w-full bg-white text-black hover:bg-zinc-200 font-medium rounded-xl"
          >
            Launch Live Playwright Inspection
          </Button>
        </DialogContent>
      </Dialog>

      {/* Lightbox Modal for Live Inspection Screenshots */}
      <Dialog open={Boolean(lightboxImageUrl)} onOpenChange={() => setLightboxImageUrl(null)}>
        <DialogContent className="bg-[#14120B] border-white/10 text-white max-w-4xl p-2 rounded-2xl">
          {lightboxImageUrl && (
            <img
              src={lightboxImageUrl}
              alt="Full resolution browser inspection screenshot"
              className="w-full h-auto max-h-[82vh] object-contain rounded-xl"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
