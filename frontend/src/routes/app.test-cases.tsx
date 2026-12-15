import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Download, Search, Loader2, Trash2, Pencil, FileText, FileSpreadsheet,
  Plus, CheckCircle2, XCircle, ChevronDown, ShieldCheck
} from "lucide-react";
import { GeminiIcon } from "@/components/gemini-icon";
import { useApp, type TestCase, type Priority, type TestType, type TestStatus, type ApprovalStatus } from "@/lib/store";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { exportCSV, exportPDF } from "@/lib/export";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { HighlightText } from "@/components/highlight-text";

export const Route = createFileRoute("/app/test-cases")({
  component: TestCasesPage,
  head: () => ({ meta: [{ title: "Test Case Repository — Speclane" }] }),
});

// ─── Style Helpers ───────────────────────────────────────────────────────────

const getTypeBadge = (type: string) => {
  switch (type) {
    case "positive":
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/20 text-[10px] font-bold text-green-600 dark:text-green-400 uppercase tracking-wider"><div className="w-1 h-1 rounded-full bg-green-500 dark:bg-green-400" />{type}</div>;
    case "negative":
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider"><div className="w-1 h-1 rounded-full bg-red-500 dark:bg-red-400" />{type}</div>;
    case "edge":
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-[10px] font-bold text-yellow-600 dark:text-yellow-400 uppercase tracking-wider"><div className="w-1 h-1 rounded-full bg-yellow-500 dark:bg-yellow-400" />{type}</div>;
    default:
      return null;
  }
};

const getPriorityBadge = (pri: string) => {
  switch (pri) {
    case "High":
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] font-bold text-red-500 dark:text-red-400 uppercase tracking-wider"><div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />{pri}</div>;
    case "Medium":
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-[10px] font-bold text-yellow-600 dark:text-yellow-400 uppercase tracking-wider"><div className="w-1.5 h-1.5 rounded-full bg-yellow-500" />{pri}</div>;
    default:
      return <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/40 uppercase tracking-wider"><div className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-white/30" />{pri}</div>;
  }
};

const getStatusBadge = (status: TestStatus) => {
  if (status === "Passed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/20 text-[10px] font-bold text-green-600 dark:text-green-400 uppercase tracking-wider">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500" />Passed
      </span>
    );
  }
  if (status === "Failed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-wider">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-white/30" />Pending
    </span>
  );
};

const getApprovalBadge = (status?: ApprovalStatus) => {
  if (!status || status === "Draft") {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/40 uppercase tracking-wider">Draft</span>;
  }
  if (status === "Approved") {
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider"><CheckCircle2 className="h-3 w-3" />Approved</span>;
  }
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider"><XCircle className="h-3 w-3" />Rejected</span>;
};

// ─── Inline Priority Selector ────────────────────────────────────────────────

function InlinePriority({ value, onChange }: { value: Priority; onChange: (v: Priority) => void }) {
  const priorities: Priority[] = ["High", "Medium", "Low"];
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1 group/pri focus:outline-none" title="Change priority">
            {getPriorityBadge(value)}
            <ChevronDown className="h-3 w-3 text-slate-400 dark:text-white/30 group-hover/pri:text-primary transition-colors" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="bg-white dark:bg-[#1a1814] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl min-w-[120px]">
          {priorities.map((p) => (
            <DropdownMenuItem key={p} onClick={() => onChange(p)} className="cursor-pointer focus:bg-slate-50 dark:focus:bg-white/10">
              {getPriorityBadge(p)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// ─── Inline Status Selector ──────────────────────────────────────────────────

function InlineStatus({ value, onChange }: { value: TestStatus; onChange: (v: TestStatus) => void }) {
  const statuses: TestStatus[] = ["Pending", "Passed", "Failed"];
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-1 group/st focus:outline-none" title="Change test status">
            {getStatusBadge(value)}
            <ChevronDown className="h-3 w-3 text-slate-400 dark:text-white/30 group-hover/st:text-primary transition-colors" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="bg-white dark:bg-[#1a1814] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl min-w-[120px]">
          {statuses.map((s) => (
            <DropdownMenuItem key={s} onClick={() => onChange(s)} className="cursor-pointer focus:bg-slate-50 dark:focus:bg-white/10">
              {getStatusBadge(s)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

function TestCasesPage() {
  const { projects, requirements, testCases, fetchData, loading, approveTestCase, rejectTestCase } = useApp();
  const [project_id, setProjectId] = useState<string>("all");
  const [q, setQ] = useState("");
  const [targetReqId, setTargetReqId] = useState<string>("all");

  useEffect(() => { fetchData(); }, [fetchData]);

  const [filterType, setFilterType] = useState("all");
  const [filterPri, setFilterPri] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterApproval, setFilterApproval] = useState("all");
  const [generating, setGenerating] = useState(false);
  const [skeletons, setSkeletons] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<TestCase | null>(null);

  // Create Test Case Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newCase, setNewCase] = useState({
    project_id: "",
    module: "",
    title: "",
    steps: "",
    expected: "",
    type: "positive" as TestType,
    priority: "Medium" as Priority,
    approval_status: "Draft" as ApprovalStatus,
  });

  const remove = async (id: string) => {
    if (!confirm("Delete this test case?")) return;
    try {
      await api.delete(`/test-cases/${id}`);
      await fetchData();
      toast.success("Test case deleted");
    } catch {
      toast.error("Failed to delete");
    }
  };

  const projectRequirements = useMemo(
    () => project_id === "all" ? requirements : requirements.filter((r) => r.project_id === project_id),
    [requirements, project_id]
  );

  const rows = useMemo(() => testCases.filter((t) => {
    if (project_id !== "all" && t.project_id !== project_id) return false;
    if (targetReqId !== "all") {
      const targetReq = projectRequirements.find((r) => r.id === targetReqId);
      if (targetReq) {
        const m = t.module.toLowerCase();
        const rt = targetReq.title.toLowerCase();
        if (m !== rt && !m.includes(rt) && !rt.includes(m)) return false;
      }
    }
    if (filterType !== "all" && t.type !== filterType) return false;
    if (filterPri !== "all" && t.priority !== filterPri) return false;
    if (filterStatus !== "all" && t.status !== filterStatus) return false;
    if (filterApproval !== "all" && (t.approval_status || "Draft") !== filterApproval) return false;
    if (q && !`${t.title} ${t.module} ${t.steps} ${t.expected}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  }), [testCases, project_id, targetReqId, filterType, filterPri, filterStatus, filterApproval, q, projectRequirements]);

  const summary = useMemo(() => ({
    total: rows.length,
    passed: rows.filter((r) => r.status === "Passed").length,
    failed: rows.filter((r) => r.status === "Failed").length,
    pending: rows.filter((r) => r.status === "Pending").length,
    approved: rows.filter((r) => r.approval_status === "Approved").length,
  }), [rows]);

  const generate = async () => {
    const pid = project_id === "all" ? projects[0]?.id : project_id;
    if (!pid) return toast.error("Create a project first");
    setGenerating(true);
    setSkeletons(6);
    try {
      await api.post('/generate', {
        project_id: pid,
        requirement_id: targetReqId === "all" ? undefined : targetReqId
      });
      await fetchData();
      toast.success("AI Generation Complete!");
    } catch (err: any) {
      toast.error(err.error || err.message || "Generation failed");
    } finally {
      setGenerating(false);
      setSkeletons(0);
    }
  };

  const toggleAll = (checked: boolean) => setSelected(checked ? new Set(rows.map((r) => r.id)) : new Set());
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.size} test cases?`)) return;
    try {
      await Promise.all(Array.from(selected).map((id) => api.delete(`/test-cases/${id}`)));
      await fetchData();
      toast.success(`Deleted ${selected.size} test cases`);
      setSelected(new Set());
    } catch {
      toast.error("Failed to delete some test cases");
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const payload = {
      title: editing.title,
      module: editing.module,
      steps: editing.steps,
      expected: editing.expected,
      type: editing.type,
      priority: editing.priority,
      status: editing.status,
      approval_status: editing.approval_status || "Draft",
    };
    try {
      await api.patch(`/test-cases/${editing.id}`, payload);
      await fetchData();
      toast.success("Changes synced");
      setEditing(null);
    } catch {
      toast.error("Failed to update");
    }
  };

  const updateInlinePriority = async (id: string, priority: Priority) => {
    try {
      await api.patch(`/test-cases/${id}`, { priority });
      await fetchData();
      toast.success(`Priority set to ${priority}`);
    } catch {
      toast.error("Failed to update priority");
    }
  };

  const promptDefectIfFailed = (tc: TestCase) => {
    toast("Test Failed! Log a defect?", {
      duration: 10000,
      action: {
        label: "Create Defect",
        onClick: () => {
          api.post('/defects', {
            project_id: tc.project_id,
            test_case_id: tc.id,
            title: `Defect: ${tc.title}`,
            description: `Test Case Failed.\nSteps:\n${tc.steps}\n\nExpected: ${tc.expected}`,
            severity: "Major"
          }).then(async () => {
            toast.success("Defect logged in tracker");
            await api.post('/activity', {
              action: `Logged defect BUG-${tc.id.slice(-4)}: ${tc.title}`,
              category: 'Defect',
              project_id: tc.project_id
            }).catch(() => {});
            await fetchData();
          });
        }
      }
    });
  };

  const updateInlineStatus = async (tc: TestCase, status: TestStatus) => {
    try {
      await api.patch(`/test-cases/${tc.id}`, { status });
      await fetchData();
      toast.success(`Status updated to ${status}`);
      if (status === "Failed") {
        promptDefectIfFailed(tc);
      }
    } catch {
      toast.error("Failed to update status");
    }
  };

  const handleCreateTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCase.title.trim()) {
      toast.error("Test case title is required");
      return;
    }
    const pid = newCase.project_id || (project_id !== "all" ? project_id : projects[0]?.id);
    if (!pid) {
      toast.error("Please create or select a project first");
      return;
    }
    setCreating(true);
    try {
      await api.post('/test-cases', {
        project_id: pid,
        module: newCase.module.trim() || "General",
        title: newCase.title.trim(),
        steps: newCase.steps.trim() || "1. Execute test steps",
        expected: newCase.expected.trim() || "Expected outcome verified",
        type: newCase.type,
        priority: newCase.priority,
        status: "Pending",
        approval_status: newCase.approval_status,
      });
      await api.post('/activity', {
        action: `Created test case: ${newCase.title.trim()}`,
        category: 'Test Case',
        project_id: pid,
      }).catch(() => {});
      await fetchData();
      toast.success("Test case created!");
      setCreateOpen(false);
      setNewCase({
        project_id: "",
        module: "",
        title: "",
        steps: "",
        expected: "",
        type: "positive",
        priority: "Medium",
        approval_status: "Draft",
      });
    } catch {
      toast.error("Failed to create test case");
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <PageSkeleton cards={3} rows={10} />;

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-[100rem] relative">

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1">
            Test Case Repository
          </h1>
          <p className="text-slate-500 dark:text-white/50 text-sm md:text-base">
            Create, organize, approve, and track structured test cases with steps and expected outcomes.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Select value={project_id} onValueChange={(val) => { setProjectId(val); setTargetReqId("all"); }}>
            <SelectTrigger className="w-40 sm:w-48 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full focus:ring-primary/20">
              <SelectValue placeholder="Select project" />
            </SelectTrigger>
            <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl">
              <SelectItem value="all" className="focus:bg-slate-50 dark:focus:bg-white/10">All projects</SelectItem>
              {projects.map((p) => <SelectItem key={p.id} value={p.id} className="focus:bg-slate-50 dark:focus:bg-white/10">{p.name}</SelectItem>)}
            </SelectContent>
          </Select>

          <Select value={targetReqId} onValueChange={setTargetReqId}>
            <SelectTrigger className="w-48 sm:w-56 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full focus:ring-primary/20">
              <SelectValue placeholder="Target Module" />
            </SelectTrigger>
            <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl max-h-[300px]">
              <SelectItem value="all" className="focus:bg-slate-50 dark:focus:bg-white/10 font-medium">All requirements</SelectItem>
              {projectRequirements.map((r) => (
                <SelectItem key={r.id} value={r.id} className="focus:bg-slate-50 dark:focus:bg-white/10">{r.title}</SelectItem>
              ))}
              {projectRequirements.length === 0 && (
                <div className="px-2 py-3 text-center text-xs text-muted-foreground">No requirements found</div>
              )}
            </SelectContent>
          </Select>

          <Button onClick={() => setCreateOpen(true)} variant="outline" className="h-10 px-5 rounded-full font-semibold border-primary/40 text-primary hover:bg-primary/10">
            <Plus className="mr-1.5 h-4 w-4" /> New Test Case
          </Button>

          <Button onClick={generate} disabled={generating} className="gradient-bg text-primary-foreground border border-primary/50 relative group overflow-hidden h-10 px-6 rounded-full font-semibold hover:scale-[1.02] transition-transform shadow-none">
            {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin relative z-10" /> : <GeminiIcon className="mr-2 h-4 w-4 relative z-10 object-contain" />}
            <span className="relative z-10">{generating ? "Generating…" : "Generate with AI"}</span>
          </Button>
        </div>
      </div>

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 relative z-10">
        {[
          { label: "Total Cases", val: summary.total, cls: "text-slate-900 dark:text-white" },
          { label: "Approved", val: summary.approved, cls: "text-emerald-500" },
          { label: "Passed", val: summary.passed, cls: "text-green-500" },
          { label: "Failed", val: summary.failed, cls: "text-red-500" },
          { label: "Pending", val: summary.pending, cls: "text-amber-500" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] px-4 py-3 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-white/40">{item.label}</span>
            <span className={`text-xl font-black font-mono ${item.cls}`}>{item.val}</span>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-4 shadow-none relative z-10">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-4 top-3 h-4 w-4 text-slate-400 dark:text-white/40" />
            <Input
              placeholder="Search by title, module, steps or expected outcome..."
              className="pl-11 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white focus:border-primary focus:ring-primary/20 rounded-full"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-28 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full text-xs">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="positive">Positive</SelectItem>
                <SelectItem value="negative">Negative</SelectItem>
                <SelectItem value="edge">Edge</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterPri} onValueChange={setFilterPri}>
              <SelectTrigger className="w-32 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full text-xs">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">
                <SelectItem value="all">All priorities</SelectItem>
                <SelectItem value="High">High</SelectItem>
                <SelectItem value="Medium">Medium</SelectItem>
                <SelectItem value="Low">Low</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-32 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full text-xs">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="Pending">Pending</SelectItem>
                <SelectItem value="Passed">Passed</SelectItem>
                <SelectItem value="Failed">Failed</SelectItem>
              </SelectContent>
            </Select>

            <Select value={filterApproval} onValueChange={setFilterApproval}>
              <SelectTrigger className="w-36 h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full text-xs">
                <ShieldCheck className="h-3.5 w-3.5 mr-1 shrink-0 text-primary" />
                <SelectValue placeholder="Approval" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">
                <SelectItem value="all">All approvals</SelectItem>
                <SelectItem value="Draft">Draft</SelectItem>
                <SelectItem value="Approved">Approved</SelectItem>
                <SelectItem value="Rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>

            {selected.size > 0 && (
              <Button variant="outline" size="sm" onClick={bulkDelete} className="border-red-500/20 bg-red-500/10 text-red-500 hover:bg-red-500/20 rounded-full h-10 px-4">
                <Trash2 className="mr-2 h-4 w-4" /> Delete ({selected.size})
              </Button>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-full h-10 px-4">
                  <Download className="mr-2 h-4 w-4" /> Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl">
                <DropdownMenuItem onClick={() => exportPDF(rows)} className="focus:bg-slate-50 dark:focus:bg-white/10"><FileText className="mr-2 h-4 w-4" /> Export PDF</DropdownMenuItem>
                <DropdownMenuItem onClick={() => exportCSV(rows)} className="focus:bg-slate-50 dark:focus:bg-white/10"><FileSpreadsheet className="mr-2 h-4 w-4" /> Export CSV</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* ── Table View ── */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] overflow-hidden shadow-none relative z-10">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-400 dark:text-white/30 uppercase tracking-widest bg-slate-50/50 dark:bg-white/[0.02]">
                <th className="py-3.5 pl-4 pr-2 w-10">
                  <Checkbox checked={selected.size === rows.length && rows.length > 0} onCheckedChange={(v) => toggleAll(!!v)} className="border-slate-300 dark:border-white/20 data-[state=checked]:bg-primary data-[state=checked]:border-primary" />
                </th>
                <th className="py-3.5 w-36 pr-3">Module</th>
                <th className="py-3.5 pr-3">Test Case</th>
                <th className="py-3.5 w-44 pr-3">Expected</th>
                <th className="py-3.5 w-24 pr-3">Type</th>
                <th className="py-3.5 w-28 pr-3">Priority</th>
                <th className="py-3.5 w-28 pr-3">Status</th>
                <th className="py-3.5 w-36 pr-2">Approval</th>
                <th className="py-3.5 pr-4 w-20 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {generating && Array.from({ length: skeletons }).map((_, i) => (
                <tr key={`sk-${i}`} className="animate-pulse">
                  <td className="py-6 pl-6"><Skeleton className="h-4 w-4 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-20 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-full bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-full bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-16 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-16 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-4"><Skeleton className="h-4 w-16 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6"><Skeleton className="h-4 w-20 bg-slate-100 dark:bg-white/5" /></td>
                  <td className="py-6 pr-6"><Skeleton className="h-4 w-10 bg-slate-100 dark:bg-white/5 ml-auto" /></td>
                </tr>
              ))}
              {rows.map((t) => (
                <tr key={t.id} className="group cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors" onClick={() => setEditing(t)}>
                  <td className="py-4 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={selected.has(t.id)} onCheckedChange={() => toggleOne(t.id)} className="border-slate-300 dark:border-white/20 data-[state=checked]:bg-primary data-[state=checked]:border-primary" />
                  </td>
                  <td className="py-4 pr-3">
                    <div title={t.module} className="inline-flex items-center px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px] font-mono font-bold text-slate-600 dark:text-white/70 group-hover:text-primary group-hover:border-primary/30 transition-colors whitespace-nowrap max-w-[140px] truncate">
                      <HighlightText text={t.module} query={q} />
                    </div>
                  </td>
                  <td className="py-4 pr-3 max-w-[260px]">
                    <div className="font-bold text-slate-900 dark:text-white text-sm mb-0.5 line-clamp-2"><HighlightText text={t.title} query={q} /></div>
                    <div className="text-xs text-slate-400 dark:text-white/40 line-clamp-1 group-hover:text-slate-600 dark:group-hover:text-white/60 transition-colors font-mono"><HighlightText text={t.steps} query={q} /></div>
                  </td>
                  <td className="py-4 pr-3 max-w-[180px]">
                    <div title={t.expected} className="text-xs text-slate-500 dark:text-white/50 line-clamp-2"><HighlightText text={t.expected} query={q} /></div>
                  </td>
                  <td className="py-4 pr-3">{getTypeBadge(t.type)}</td>
                  <td className="py-4 pr-3" onClick={(e) => e.stopPropagation()}>
                    <InlinePriority value={t.priority} onChange={(p) => updateInlinePriority(t.id, p)} />
                  </td>
                  <td className="py-4 pr-3" onClick={(e) => e.stopPropagation()}>
                    <InlineStatus value={t.status} onChange={(s) => updateInlineStatus(t, s)} />
                  </td>
                  <td className="py-4 pr-2" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {getApprovalBadge(t.approval_status)}
                      <div className="flex gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                        {t.approval_status !== "Approved" && (
                          <button
                            onClick={() => approveTestCase(t.id).then(() => toast.success("Test case approved"))}
                            className="h-6 w-6 rounded-full flex items-center justify-center bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 transition-colors"
                            title="Approve"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {t.approval_status !== "Rejected" && (
                          <button
                            onClick={() => rejectTestCase(t.id).then(() => toast.success("Test case rejected"))}
                            className="h-6 w-6 rounded-full flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 text-red-500 transition-colors"
                            title="Reject"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-4 pr-4 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-slate-400 dark:text-white/50 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 rounded-full" onClick={() => setEditing(t)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-slate-400 dark:text-white/50 hover:text-red-500 hover:bg-red-500/10 rounded-full" onClick={() => remove(t.id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!generating && rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-20 text-center">
                    <div className="grid h-16 w-16 place-items-center rounded-2xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-primary mx-auto mb-6 shadow-none">
                      <GeminiIcon className="h-8 w-8 object-contain" />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">No test cases found</h3>
                    <p className="text-slate-500 dark:text-white/40 max-w-sm mx-auto text-sm">Click "New Test Case" or "Generate with AI" to populate your repository.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Create Test Case Dialog ── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-xl rounded-3xl bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="h-5 w-5 text-primary" /> Create Test Case
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateTestCase} className="space-y-4 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Project</Label>
                <Select
                  value={newCase.project_id || (project_id !== "all" ? project_id : (projects[0]?.id ?? ""))}
                  onValueChange={(v) => setNewCase({ ...newCase, project_id: v })}
                >
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10">
                    <SelectValue placeholder="Select project" />
                  </SelectTrigger>
                  <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10">
                    {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Module</Label>
                <Input
                  placeholder="e.g. Authentication, Checkout"
                  value={newCase.module}
                  onChange={(e) => setNewCase({ ...newCase, module: e.target.value })}
                  className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Test Case Title</Label>
              <Input
                placeholder="e.g. Verify user login with valid credentials"
                value={newCase.title}
                onChange={(e) => setNewCase({ ...newCase, title: e.target.value })}
                className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Test Steps</Label>
              <Textarea
                rows={4}
                value={newCase.steps}
                onChange={(e) => setNewCase({ ...newCase, steps: e.target.value })}
                placeholder={"1. Navigate to /login\n2. Enter valid email and password\n3. Click Sign In"}
                className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 font-mono text-xs resize-none"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Expected Outcome</Label>
              <Textarea
                rows={2}
                value={newCase.expected}
                onChange={(e) => setNewCase({ ...newCase, expected: e.target.value })}
                placeholder="User is redirected to the dashboard with an active session"
                className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs resize-none"
                required
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Type</Label>
                <Select value={newCase.type} onValueChange={(v) => setNewCase({ ...newCase, type: v as TestType })}>
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="positive">Positive</SelectItem>
                    <SelectItem value="negative">Negative</SelectItem>
                    <SelectItem value="edge">Edge</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Priority</Label>
                <Select value={newCase.priority} onValueChange={(v) => setNewCase({ ...newCase, priority: v as Priority })}>
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="High">High</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="Low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">Approval</Label>
                <Select value={newCase.approval_status} onValueChange={(v) => setNewCase({ ...newCase, approval_status: v as ApprovalStatus })}>
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} className="rounded-full text-xs font-bold">
                Cancel
              </Button>
              <Button type="submit" disabled={creating} className="rounded-full text-xs font-bold px-6">
                {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                Create Test Case
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── Edit Sheet ── */}
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="w-full sm:max-w-xl bg-[#14120B] border-l border-white/10 text-white overflow-y-auto p-0 shadow-none">
          <div className="absolute top-0 bottom-0 left-0 w-[2px] bg-gradient-to-b from-primary via-primary/50 to-transparent opacity-50" />
          <div className="p-8">
            <SheetHeader className="mb-8 text-left">
              <SheetTitle className="text-3xl font-black bg-gradient-to-br from-white to-white/40 bg-clip-text text-transparent">Edit Test Case</SheetTitle>
              <div className="h-1 w-12 bg-primary rounded-full mt-2" />
            </SheetHeader>

            {editing && (
              <div className="space-y-8 relative z-10">

                {/* Context & Identity */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-primary rounded-full" />
                    <h4 className="text-[10px] font-bold text-white/30 uppercase tracking-[0.2em]">Context &amp; Identity</h4>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Title</Label>
                    <Input
                      value={editing.title}
                      onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                      className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 focus:border-primary/50 rounded-xl placeholder:text-white/20"
                      placeholder="e.g. Verify user login with valid credentials"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Module</Label>
                      <Input
                        value={editing.module}
                        onChange={(e) => setEditing({ ...editing, module: e.target.value })}
                        className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 focus:border-primary/50 rounded-xl font-mono text-xs uppercase tracking-widest"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Test Type</Label>
                      <Select value={editing.type} onValueChange={(v) => setEditing({ ...editing, type: v as TestType })}>
                        <SelectTrigger className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#14120B] border border-white/10 text-white rounded-xl shadow-2xl">
                          <SelectItem value="positive" className="focus:bg-white/10">Positive</SelectItem>
                          <SelectItem value="negative" className="focus:bg-white/10">Negative</SelectItem>
                          <SelectItem value="edge" className="focus:bg-white/10">Edge</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* Execution Parameters */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-yellow-500 rounded-full" />
                    <h4 className="text-[10px] font-bold text-white/30 uppercase tracking-[0.2em]">Execution &amp; Approval</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Priority</Label>
                      <Select value={editing.priority} onValueChange={(v) => setEditing({ ...editing, priority: v as Priority })}>
                        <SelectTrigger className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#14120B] border border-white/10 text-white rounded-xl shadow-2xl">
                          <SelectItem value="High" className="focus:bg-white/10 text-red-400">High</SelectItem>
                          <SelectItem value="Medium" className="focus:bg-white/10 text-yellow-400">Medium</SelectItem>
                          <SelectItem value="Low" className="focus:bg-white/10 text-white/40">Low</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Test Status</Label>
                      <Select value={editing.status} onValueChange={(v) => {
                        setEditing({ ...editing, status: v as TestStatus });
                        if (v === "Failed") {
                          promptDefectIfFailed(editing);
                        }
                      }}>
                        <SelectTrigger className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 rounded-xl">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="bg-[#14120B] border border-white/10 text-white rounded-xl shadow-2xl">
                          <SelectItem value="Pending" className="focus:bg-white/10">Pending</SelectItem>
                          <SelectItem value="Passed" className="focus:bg-white/10 text-green-400">Passed</SelectItem>
                          <SelectItem value="Failed" className="focus:bg-white/10 text-red-400">Failed</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Approval Status */}
                  <div className="space-y-2">
                    <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Approval Status</Label>
                    <Select
                      value={editing.approval_status || "Draft"}
                      onValueChange={(v) => setEditing({ ...editing, approval_status: v as ApprovalStatus })}
                    >
                      <SelectTrigger className="bg-white/5 border-white/10 text-white h-12 focus:ring-primary/20 rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#14120B] border border-white/10 text-white rounded-xl shadow-2xl">
                        <SelectItem value="Draft" className="focus:bg-white/10 text-white/60">Draft</SelectItem>
                        <SelectItem value="Approved" className="focus:bg-white/10 text-emerald-400">Approved</SelectItem>
                        <SelectItem value="Rejected" className="focus:bg-white/10 text-red-400">Rejected</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Steps & Expected Outcome */}
                <div className="space-y-4">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-3 bg-green-500 rounded-full" />
                    <h4 className="text-[10px] font-bold text-white/30 uppercase tracking-[0.2em]">Steps &amp; Expected Outcome</h4>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Test Steps</Label>
                    <Textarea
                      rows={5}
                      value={editing.steps}
                      onChange={(e) => setEditing({ ...editing, steps: e.target.value })}
                      className="bg-white/5 border-white/10 text-white focus:ring-primary/20 focus:border-primary/50 resize-none leading-relaxed rounded-xl font-mono text-xs text-white/70 placeholder:text-white/20"
                      placeholder="1. Navigate to /login..."
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-white/50 text-[11px] font-bold uppercase tracking-wider ml-1">Expected Outcome</Label>
                    <Textarea
                      rows={3}
                      value={editing.expected}
                      onChange={(e) => setEditing({ ...editing, expected: e.target.value })}
                      className="bg-white/5 border-white/10 text-white focus:ring-primary/20 focus:border-primary/50 resize-none leading-relaxed rounded-xl text-sm text-white/80 placeholder:text-white/20"
                      placeholder="Successful redirection to dashboard..."
                    />
                  </div>
                </div>

              </div>
            )}

            <div className="mt-12 flex items-center justify-end gap-3 pb-8">
              <Button
                variant="outline"
                onClick={() => setEditing(null)}
                className="border-white/10 bg-transparent text-white/50 hover:text-white hover:bg-white/5 rounded-full h-12 px-8 font-bold text-xs uppercase tracking-widest transition-all"
              >
                Cancel
              </Button>
              <Button
                className="gradient-bg text-primary-foreground rounded-full h-12 px-10 font-black text-xs uppercase tracking-[0.15em] transition-all hover:scale-[1.02] active:scale-[0.98] shadow-none"
                onClick={saveEdit}
              >
                Sync Changes
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
