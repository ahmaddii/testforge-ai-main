import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen, Plus, Search, CheckCircle2, XCircle, Pencil, Trash2, Copy, Download,
  FolderGit2, ChevronDown, ShieldCheck, ArrowRight, Wand2, Loader2
} from "lucide-react";
import {
  useApp,
  type BDDScenarioItem,
  type Priority,
  type TestStatus,
  type ApprovalStatus,
} from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { HighlightText } from "@/components/highlight-text";

export const Route = createFileRoute("/app/bdd-scenarios")({
  component: BDDScenariosPage,
  head: () => ({ meta: [{ title: "BDD Scenarios — Speclane" }] }),
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function GherkinBlock({ gherkin, query = "" }: { gherkin: string; query?: string }) {
  return (
    <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words text-slate-700 dark:text-white/80 bg-slate-50 dark:bg-white/[0.03] p-4 rounded-2xl border border-slate-200 dark:border-white/10 overflow-x-auto">
      {gherkin.split("\n").map((line, i) => {
        const kw = line.trim().split(" ")[0];
        const isKeyword = ["Feature:", "Scenario:", "Given", "When", "Then", "And", "But"].includes(kw);
        return (
          <span key={i} className={isKeyword ? "text-primary font-bold" : ""}>
            <HighlightText text={line} query={query} />
            {"\n"}
          </span>
        );
      })}
    </pre>
  );
}

const getPriorityBadge = (pri: Priority) => {
  if (pri === "High")
    return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] font-bold text-red-500 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />High</span>;
  if (pri === "Medium")
    return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/20 text-[10px] font-bold text-yellow-600 dark:text-yellow-400 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-yellow-500" />Medium</span>;
  return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/40 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-slate-400" />Low</span>;
};

const getStatusBadge = (status: TestStatus) => {
  if (status === "Passed")
    return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/20 text-[10px] font-bold text-green-600 dark:text-green-400 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-green-500" />Passed</span>;
  if (status === "Failed")
    return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />Failed</span>;
  return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/50 uppercase tracking-wider"><span className="w-1.5 h-1.5 rounded-full bg-slate-400" />Pending</span>;
};

const getApprovalBadge = (status?: ApprovalStatus) => {
  if (status === "Approved")
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider"><CheckCircle2 className="h-3 w-3" />Approved</span>;
  if (status === "Rejected")
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider"><XCircle className="h-3 w-3" />Rejected</span>;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[10px] font-bold text-slate-500 dark:text-white/40 uppercase tracking-wider">Draft</span>;
};

// ─── Main Page ────────────────────────────────────────────────────────────────

function BDDScenariosPage() {
  const {
    projects,
    bddScenarios,
    fetchData,
    addBDDScenario,
    updateBDDScenario,
    deleteBDDScenario,
    addTestCase,
  } = useApp();

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const [projectId, setProjectId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [filterPriority, setFilterPriority] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterApproval, setFilterApproval] = useState("all");

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({
    project_id: "",
    feature: "",
    title: "",
    given: "",
    when: "",
    then: "",
    priority: "High" as Priority,
    approval_status: "Draft" as ApprovalStatus,
  });

  // Edit sheet
  const [editing, setEditing] = useState<BDDScenarioItem | null>(null);

  const rows = useMemo(() => {
    return bddScenarios.filter((s) => {
      if (projectId !== "all" && s.project_id !== projectId) return false;
      if (filterPriority !== "all" && s.priority !== filterPriority) return false;
      if (filterStatus !== "all" && s.status !== filterStatus) return false;
      if (filterApproval !== "all" && (s.approval_status || "Draft") !== filterApproval) return false;
      if (search && !`${s.feature} ${s.title} ${s.gherkin}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [bddScenarios, projectId, filterPriority, filterStatus, filterApproval, search]);

  const summary = useMemo(() => ({
    total: rows.length,
    approved: rows.filter((r) => r.approval_status === "Approved").length,
    passed: rows.filter((r) => r.status === "Passed").length,
    failed: rows.filter((r) => r.status === "Failed").length,
    pending: rows.filter((r) => r.status === "Pending").length,
  }), [rows]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.feature.trim() || !draft.title.trim()) {
      toast.error("Feature and Scenario title are required");
      return;
    }
    const targetPid = draft.project_id || (projectId !== "all" ? projectId : projects[0]?.id);
    const gherkin = `Feature: ${draft.feature.trim()}\n  Scenario: ${draft.title.trim()}\n    Given ${draft.given.trim() || "the system is ready"}\n    When ${draft.when.trim() || "the user performs the action"}\n    Then ${draft.then.trim() || "the expected outcome is observed"}`;

    setCreating(true);
    try {
      const created = await addBDDScenario({
        project_id: targetPid,
        feature: draft.feature.trim(),
        title: draft.title.trim(),
        gherkin,
        given: draft.given.trim(),
        when: draft.when.trim(),
        then: draft.then.trim(),
        priority: draft.priority,
        status: "Pending",
        approval_status: draft.approval_status,
      });
      if (created) {
        toast.success(`Created BDD scenario "${draft.title.trim()}"`);
        setCreateOpen(false);
        setDraft({
          project_id: "",
          feature: "",
          title: "",
          given: "",
          when: "",
          then: "",
          priority: "High",
          approval_status: "Draft",
        });
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    await updateBDDScenario(editing.id, {
      feature: editing.feature,
      title: editing.title,
      gherkin: editing.gherkin,
      priority: editing.priority,
      status: editing.status,
      approval_status: editing.approval_status,
    });
    toast.success("BDD scenario updated");
    setEditing(null);
  };

  const handleExportFeatureFile = () => {
    if (rows.length === 0) return toast.error("No BDD scenarios to export");
    const content = rows.map((r) => r.gherkin).join("\n\n");
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bdd-scenarios.feature";
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} scenario(s) to bdd-scenarios.feature`);
  };

  const handleCopyGherkin = (gherkin: string) => {
    navigator.clipboard.writeText(gherkin);
    toast.success("Gherkin copied to clipboard");
  };

  const handlePromoteToTestCase = async (sc: BDDScenarioItem) => {
    const givenMatch = sc.gherkin.match(/Given\s+(.+)/i);
    const whenMatch = sc.gherkin.match(/When\s+(.+)/i);
    const thenMatch = sc.gherkin.match(/Then\s+(.+)/i);
    const steps = [
      givenMatch ? `Given: ${givenMatch[1].trim()}` : sc.given ? `Given: ${sc.given}` : "",
      whenMatch ? `When: ${whenMatch[1].trim()}` : sc.when ? `When: ${sc.when}` : "",
    ]
      .filter(Boolean)
      .join("\n") || sc.gherkin;

    await addTestCase({
      project_id: sc.project_id || projects[0]?.id,
      module: sc.feature,
      title: sc.title,
      steps,
      expected: thenMatch?.[1]?.trim() || sc.then || "Expected outcome verified",
      type: "positive",
      priority: sc.priority,
      status: sc.status,
      approval_status: sc.approval_status,
    });
    toast.success(`Promoted "${sc.title}" to Test Cases!`);
  };

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-7xl relative">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1 flex items-center gap-3">
            <BookOpen className="h-8 w-8 text-primary" /> BDD Scenarios
          </h1>
          <p className="text-slate-500 dark:text-white/50 text-sm md:text-base">
            Dedicated Gherkin repository for AI-generated and authored Feature / Scenario / Given / When / Then specs.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {projects.length > 0 && (
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger className="w-44 h-10 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full text-xs font-semibold">
                <FolderGit2 className="mr-1.5 h-4 w-4 text-primary" />
                <SelectValue placeholder="All Projects" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 rounded-xl">
                <SelectItem value="all">All Projects</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button onClick={() => setCreateOpen(true)} variant="outline" className="h-10 px-5 rounded-full font-semibold border-primary/40 text-primary hover:bg-primary/10">
            <Plus className="mr-1.5 h-4 w-4" /> New BDD Scenario
          </Button>

          <Link to="/app/ai-generator">
            <Button className="gradient-bg text-primary-foreground h-10 px-5 rounded-full font-semibold shadow-none">
              <Wand2 className="mr-1.5 h-4 w-4" /> Generate with AI
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 relative z-10">
        {[
          { label: "Total BDD", val: summary.total, cls: "text-slate-900 dark:text-white" },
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

      {/* Filters Toolbar */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-4 relative z-10 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="absolute left-4 top-3 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search by feature, scenario title, or Gherkin step..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-11 h-10 rounded-full bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10"
          />
        </div>

        <Select value={filterPriority} onValueChange={setFilterPriority}>
          <SelectTrigger className="w-32 h-10 rounded-full bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
            <SelectValue placeholder="Priority" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="High">High</SelectItem>
            <SelectItem value="Medium">Medium</SelectItem>
            <SelectItem value="Low">Low</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-32 h-10 rounded-full bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Passed">Passed</SelectItem>
            <SelectItem value="Failed">Failed</SelectItem>
          </SelectContent>
        </Select>

        <Select value={filterApproval} onValueChange={setFilterApproval}>
          <SelectTrigger className="w-32 h-10 rounded-full bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs">
            <ShieldCheck className="h-3.5 w-3.5 mr-1 text-primary" />
            <SelectValue placeholder="Approval" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All approvals</SelectItem>
            <SelectItem value="Draft">Draft</SelectItem>
            <SelectItem value="Approved">Approved</SelectItem>
            <SelectItem value="Rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>

        <Button onClick={handleExportFeatureFile} variant="outline" size="sm" className="rounded-full h-10 px-4 border-slate-200 dark:border-white/10 text-xs font-bold">
          <Download className="mr-1.5 h-3.5 w-3.5" /> Export .feature
        </Button>
      </div>

      {/* Scenarios List */}
      {rows.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] py-20 px-6 text-center space-y-4">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary">
            <BookOpen className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white">No BDD scenarios saved yet</h3>
          <p className="text-sm text-slate-500 dark:text-white/40 max-w-md mx-auto">
            Generate BDD Gherkin scenarios in AI Test Generator and save them here, or create one manually.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Button onClick={() => setCreateOpen(true)} variant="outline" className="rounded-full">
              <Plus className="mr-1.5 h-4 w-4" /> New BDD Scenario
            </Button>
            <Link to="/app/ai-generator">
              <Button className="rounded-full">
                <Wand2 className="mr-1.5 h-4 w-4" /> Open AI Test Generator
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 relative z-10">
          {rows.map((sc) => {
            const proj = projects.find((p) => p.id === sc.project_id);
            return (
              <div
                key={sc.id}
                className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-5 flex flex-col justify-between gap-4 hover:border-primary/40 transition-all"
              >
                <div className="space-y-3">
                  {/* Top row */}
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-mono font-bold uppercase tracking-wider">
                        Feature: <HighlightText text={sc.feature} query={search} />
                      </span>
                      {getApprovalBadge(sc.approval_status)}
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Priority dropdown */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="flex items-center gap-1 focus:outline-none">
                            {getPriorityBadge(sc.priority)}
                            <ChevronDown className="h-3 w-3 text-slate-400" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {(["High", "Medium", "Low"] as Priority[]).map((p) => (
                            <DropdownMenuItem
                              key={p}
                              onClick={async () => {
                                await updateBDDScenario(sc.id, { priority: p });
                                toast.success(`Priority set to ${p}`);
                              }}
                            >
                              {getPriorityBadge(p)}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      {/* Status dropdown */}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="flex items-center gap-1 focus:outline-none">
                            {getStatusBadge(sc.status)}
                            <ChevronDown className="h-3 w-3 text-slate-400" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {(["Pending", "Passed", "Failed"] as TestStatus[]).map((st) => (
                            <DropdownMenuItem
                              key={st}
                              onClick={async () => {
                                await updateBDDScenario(sc.id, { status: st });
                                toast.success(`Status set to ${st}`);
                              }}
                            >
                              {getStatusBadge(st)}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {/* Title & Project */}
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug"><HighlightText text={sc.title} query={search} /></h3>
                    {proj && (
                      <p className="text-[11px] text-slate-400 dark:text-white/40 mt-0.5 flex items-center gap-1">
                        <FolderGit2 className="h-3 w-3" /> {proj.name}
                      </p>
                    )}
                  </div>

                  {/* Gherkin block */}
                  <GherkinBlock gherkin={sc.gherkin} query={search} />
                </div>

                {/* Footer Actions */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-1.5">
                    {sc.approval_status !== "Approved" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await updateBDDScenario(sc.id, { approval_status: "Approved" });
                          toast.success("BDD scenario approved");
                        }}
                        className="h-7 px-2.5 text-[10px] font-bold bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 rounded-full uppercase"
                      >
                        <CheckCircle2 className="h-3 w-3 mr-1" /> Approve
                      </Button>
                    )}
                    {sc.approval_status !== "Rejected" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          await updateBDDScenario(sc.id, { approval_status: "Rejected" });
                          toast.success("BDD scenario rejected");
                        }}
                        className="h-7 px-2.5 text-[10px] font-bold bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400 hover:bg-red-500/20 rounded-full uppercase"
                      >
                        <XCircle className="h-3 w-3 mr-1" /> Reject
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handlePromoteToTestCase(sc)}
                      className="h-7 px-2.5 text-[11px] font-semibold text-primary hover:bg-primary/10 rounded-full"
                      title="Also add as a Test Case in Test Cases table"
                    >
                      To Test Case <ArrowRight className="h-3 w-3 ml-1" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleCopyGherkin(sc.gherkin)}
                      className="h-7 w-7 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      title="Copy Gherkin"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => setEditing(sc)}
                      className="h-7 w-7 rounded-full text-slate-400 hover:text-primary"
                      title="Edit Gherkin"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => {
                        if (confirm(`Delete BDD scenario "${sc.title}"?`)) {
                          deleteBDDScenario(sc.id);
                          toast.success("BDD scenario deleted");
                        }
                      }}
                      className="h-7 w-7 rounded-full text-slate-400 hover:text-red-500"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create BDD Scenario Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-xl rounded-3xl bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" /> Create BDD Scenario
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4 pt-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-500">Project</Label>
                <Select
                  value={draft.project_id || (projectId !== "all" ? projectId : projects[0]?.id || "")}
                  onValueChange={(v) => setDraft({ ...draft, project_id: v })}
                >
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5">
                    <SelectValue placeholder="Select project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-500">Feature Name</Label>
                <Input
                  placeholder="e.g. Waitlist Email Submission"
                  value={draft.feature}
                  onChange={(e) => setDraft({ ...draft, feature: e.target.value })}
                  className="rounded-xl h-10 bg-slate-50 dark:bg-white/5"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase text-slate-500">Scenario Title</Label>
              <Input
                placeholder="e.g. Successful submission with a valid email address"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="rounded-xl h-10 bg-slate-50 dark:bg-white/5"
                required
              />
            </div>

            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] overflow-hidden">
                <div className="px-3.5 py-1.5 border-b border-slate-200/70 dark:border-white/5 text-[10px] font-bold font-mono text-primary uppercase">Given (precondition)</div>
                <Textarea rows={2} value={draft.given} onChange={(e) => setDraft({ ...draft, given: e.target.value })} placeholder="the user is on the landing page" className="bg-transparent border-0 focus-visible:ring-0 font-mono text-xs resize-none" required />
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] overflow-hidden">
                <div className="px-3.5 py-1.5 border-b border-slate-200/70 dark:border-white/5 text-[10px] font-bold font-mono text-amber-500 uppercase">When (action)</div>
                <Textarea rows={2} value={draft.when} onChange={(e) => setDraft({ ...draft, when: e.target.value })} placeholder="the user enters a valid email and submits" className="bg-transparent border-0 focus-visible:ring-0 font-mono text-xs resize-none" required />
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/[0.02] overflow-hidden">
                <div className="px-3.5 py-1.5 border-b border-slate-200/70 dark:border-white/5 text-[10px] font-bold font-mono text-emerald-500 uppercase">Then (expected outcome)</div>
                <Textarea rows={2} value={draft.then} onChange={(e) => setDraft({ ...draft, then: e.target.value })} placeholder="a confirmation message is displayed" className="bg-transparent border-0 focus-visible:ring-0 font-mono text-xs resize-none" required />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-500">Priority</Label>
                <Select value={draft.priority} onValueChange={(v) => setDraft({ ...draft, priority: v as Priority })}>
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="High">High</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="Low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-slate-500">Approval</Label>
                <Select value={draft.approval_status} onValueChange={(v) => setDraft({ ...draft, approval_status: v as ApprovalStatus })}>
                  <SelectTrigger className="rounded-xl h-10 bg-slate-50 dark:bg-white/5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Draft">Draft</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} className="rounded-full text-xs font-bold">Cancel</Button>
              <Button type="submit" disabled={creating} className="rounded-full text-xs font-bold px-6">
                {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                Save BDD Scenario
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Sheet */}
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="w-full sm:max-w-xl bg-[#14120B] border-l border-white/10 text-white overflow-y-auto p-8">
          <SheetHeader className="mb-6 text-left">
            <SheetTitle className="text-2xl font-black text-white">Edit BDD Scenario</SheetTitle>
          </SheetHeader>
          {editing && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-white/50">Feature</Label>
                <Input
                  value={editing.feature}
                  onChange={(e) => setEditing({ ...editing, feature: e.target.value })}
                  className="bg-white/5 border-white/10 text-white rounded-xl h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-white/50">Scenario Title</Label>
                <Input
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="bg-white/5 border-white/10 text-white rounded-xl h-11"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-white/50">Gherkin Specification</Label>
                <Textarea
                  rows={8}
                  value={editing.gherkin}
                  onChange={(e) => setEditing({ ...editing, gherkin: e.target.value })}
                  className="bg-white/5 border-white/10 text-white font-mono text-xs rounded-xl"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase text-white/50">Priority</Label>
                  <Select value={editing.priority} onValueChange={(v) => setEditing({ ...editing, priority: v as Priority })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="High">High</SelectItem>
                      <SelectItem value="Medium">Medium</SelectItem>
                      <SelectItem value="Low">Low</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase text-white/50">Status</Label>
                  <Select value={editing.status} onValueChange={(v) => setEditing({ ...editing, status: v as TestStatus })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="Pending">Pending</SelectItem>
                      <SelectItem value="Passed">Passed</SelectItem>
                      <SelectItem value="Failed">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold uppercase text-white/50">Approval</Label>
                  <Select value={editing.approval_status} onValueChange={(v) => setEditing({ ...editing, approval_status: v as ApprovalStatus })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="Draft">Draft</SelectItem>
                      <SelectItem value="Approved">Approved</SelectItem>
                      <SelectItem value="Rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-6">
                <Button variant="outline" onClick={() => setEditing(null)} className="rounded-full border-white/10 text-white/60">Cancel</Button>
                <Button onClick={handleSaveEdit} className="rounded-full px-8 font-bold">Save Changes</Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

