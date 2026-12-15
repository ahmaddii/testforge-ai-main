import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Plus, Search, Calendar, CheckCircle2, XCircle, AlertCircle, Clock, Filter,
  ArrowRight, Layers, Trash2, FolderGit2, ListChecks, ChevronDown, Tag, MoveRight,
  Pencil, ArrowUpDown
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { useApp, type TestPlanItem } from "@/lib/store";
import { HighlightText } from "@/components/highlight-text";
import { toast } from "sonner";

export const Route = createFileRoute("/app/test-plans")({
  component: TestPlansPage,
});

// ── Status badge helper ────────────────────────────────────────────────────────
function statusClass(status: string) {
  if (status === "In Progress") return "bg-primary/10 text-primary border border-primary/20";
  if (status === "Completed") return "bg-green-500/10 text-green-500 border border-green-500/20";
  return "bg-amber-500/10 text-amber-500 border border-amber-500/20";
}
function statusDot(status: string) {
  if (status === "In Progress") return "bg-primary";
  if (status === "Completed") return "bg-green-500";
  return "bg-amber-500";
}

// ── Manage Test Cases Dialog ───────────────────────────────────────────────────
interface ManageTestCasesDialogProps {
  planId: string;
  planName: string;
  projectId: string;
  open: boolean;
  onClose: () => void;
}

function ManageTestCasesDialog({ planId, planName, projectId, open, onClose }: ManageTestCasesDialogProps) {
  const testCases = useApp((s) => s.testCases);
  const planTestCaseIds = useApp((s) => s.planTestCaseIds);
  const setPlanTestCaseIds = useApp((s) => s.setPlanTestCaseIds);

  const [showAllProjects, setShowAllProjects] = useState(false);

  const projectOnlyCount = testCases.filter(
    (t) => !projectId || t.project_id === projectId
  ).length;

  const projectCases = showAllProjects || !projectId
    ? testCases
    : testCases.filter((t) => t.project_id === projectId);
  const assignedIds: string[] = planTestCaseIds[planId] ?? [];

  const [draft, setDraft] = useState<string[]>(() => assignedIds);
  const [caseSearch, setCaseSearch] = useState("");
  const [saving, setSaving] = useState(false);

  const filteredProjectCases = projectCases.filter((t) =>
    !caseSearch || `${t.title} ${t.module}`.toLowerCase().includes(caseSearch.toLowerCase())
  );

  const available = filteredProjectCases.filter((t) => !draft.includes(t.id));
  const assigned = testCases.filter((t) => draft.includes(t.id));

  const addToPlan = (id: string) => setDraft((prev) => (prev.includes(id) ? prev : [...prev, id]));
  const removeFromPlan = (id: string) => setDraft((prev) => prev.filter((x) => x !== id));
  const addAllAvailable = () => setDraft((prev) => Array.from(new Set([...prev, ...available.map((t) => t.id)])));
  const clearAll = () => setDraft([]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await setPlanTestCaseIds(planId, draft);
      toast.success(`Updated "${planName}" with ${draft.length} grouped test case${draft.length === 1 ? "" : "s"}`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-2xl rounded-3xl bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 p-6 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-primary" />
            Group Test Cases — {planName}
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Filter available test cases by title or module..."
              value={caseSearch}
              onChange={(e) => setCaseSearch(e.target.value)}
              className="pl-9 h-9 rounded-xl text-xs bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10"
            />
          </div>
          {projectId && testCases.length > projectOnlyCount && (
            <div className="flex items-center rounded-xl bg-slate-100 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-white/10 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setShowAllProjects(false)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  !showAllProjects
                    ? "bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-white/40 hover:text-slate-800 dark:hover:text-white/70"
                }`}
              >
                This Project ({projectOnlyCount})
              </button>
              <button
                type="button"
                onClick={() => setShowAllProjects(true)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  showAllProjects
                    ? "bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-white/40 hover:text-slate-800 dark:hover:text-white/70"
                }`}
              >
                All Projects ({testCases.length})
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3" style={{ minHeight: 300 }}>
          {/* Available column */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-bold text-slate-600 dark:text-white/60 uppercase tracking-wider">
                Available ({available.length})
              </p>
              {available.length > 0 && (
                <button onClick={addAllAvailable} className="text-[10px] font-bold text-primary hover:underline">
                  Add all
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 max-h-72 pr-1">
              {available.length === 0 && (
                <p className="text-xs text-slate-400 dark:text-white/30 italic py-6 text-center">
                  {projectCases.length === 0 ? "No test cases in this project yet" : "All matching test cases are in this plan"}
                </p>
              )}
              {available.map((tc) => (
                <button
                  key={tc.id}
                  onClick={() => addToPlan(tc.id)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-primary hover:bg-primary/5 transition-all group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-white/80 line-clamp-1">{tc.title}</span>
                    <MoveRight className="h-3.5 w-3.5 text-slate-300 dark:text-white/20 group-hover:text-primary shrink-0 transition-colors" />
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] text-slate-400 dark:text-white/40 truncate">{tc.module}</span>
                    <span className="text-[10px] font-mono text-slate-400">· {tc.priority}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Assigned column */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs font-bold text-primary uppercase tracking-wider">
                In This Plan ({assigned.length})
              </p>
              {assigned.length > 0 && (
                <button onClick={clearAll} className="text-[10px] font-bold text-red-500 hover:underline">
                  Clear all
                </button>
              )}
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 max-h-72 pr-1">
              {assigned.length === 0 && (
                <p className="text-xs text-slate-400 dark:text-white/30 italic py-6 text-center">
                  Click test cases on the left to group them here
                </p>
              )}
              {assigned.map((tc) => (
                <button
                  key={tc.id}
                  onClick={() => removeFromPlan(tc.id)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-primary/5 border border-primary/20 hover:border-red-400 hover:bg-red-500/5 transition-all group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-white/80 line-clamp-1">{tc.title}</span>
                    <XCircle className="h-3.5 w-3.5 text-primary/40 group-hover:text-red-400 shrink-0 transition-colors" />
                  </div>
                  <span className="text-[10px] text-slate-400 dark:text-white/40">{tc.module}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10 mt-4">
          <Button variant="outline" onClick={onClose} className="rounded-full border-slate-200 dark:border-white/10 text-xs font-bold">
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving} className="rounded-full shadow-none text-xs font-bold px-6">
            {saving ? "Saving..." : `Save Grouping (${draft.length})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
function TestPlansPage() {
  const navigate = useNavigate();
  const testPlans = useApp((s) => s.testPlans);
  const testCases = useApp((s) => s.testCases);
  const projects = useApp((s) => s.projects);
  const environments = useApp((s) => s.environments);
  const releases = useApp((s) => s.releases);
  const fetchData = useApp((s) => s.fetchData);
  const addTestPlan = useApp((s) => s.addTestPlan);
  const updateTestPlan = useApp((s) => s.updateTestPlan);
  const deleteTestPlan = useApp((s) => s.deleteTestPlan);
  const updateTestPlanStatus = useApp((s) => s.updateTestPlanStatus);
  const planTestCaseIds = useApp((s) => s.planTestCaseIds);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"newest" | "name" | "start_date">("newest");
  const [isOpen, setIsOpen] = useState(false);
  const [newPlan, setNewPlan] = useState({
    name: "",
    sprint: "",
    start_date: new Date().toISOString().split("T")[0],
    end_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
    project_id: "",
    release_id: "",
    status: "Planned" as TestPlanItem["status"],
  });
  const [managePlanId, setManagePlanId] = useState<string | null>(null);
  const [editingPlan, setEditingPlan] = useState<TestPlanItem | null>(null);

  const filteredPlans = useMemo(() => {
    const list = testPlans.filter((p) => {
      const linkedRelease = releases.find((r) => r.id === p.release_id);
      const q = search.toLowerCase();
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sprint.toLowerCase().includes(q) ||
        (linkedRelease?.version.toLowerCase().includes(q) ?? false);
      const matchStatus = filterStatus === "ALL" || p.status.toUpperCase() === filterStatus;
      const matchProject = selectedProjectId === "all" || p.project_id === selectedProjectId;
      return matchQuery && matchStatus && matchProject;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "start_date") return (a.start_date || "").localeCompare(b.start_date || "");
      return (b.created_at || "").localeCompare(a.created_at || "");
    });
  }, [testPlans, releases, search, filterStatus, selectedProjectId, sortBy]);

  const summary = useMemo(() => ({
    total: filteredPlans.length,
    planned: filteredPlans.filter((p) => p.status === "Planned").length,
    inProgress: filteredPlans.filter((p) => p.status === "In Progress").length,
    completed: filteredPlans.filter((p) => p.status === "Completed").length,
  }), [filteredPlans]);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlan.name.trim() || !newPlan.sprint.trim()) return;
    const targetProject = newPlan.project_id || (projects[0]?.id ?? "");
    await addTestPlan({
      name: newPlan.name.trim(),
      sprint: newPlan.sprint.trim(),
      start_date: newPlan.start_date,
      end_date: newPlan.end_date,
      project_id: targetProject,
      status: newPlan.status,
      release_id: newPlan.release_id || undefined,
    });
    toast.success(`Created test plan "${newPlan.name.trim()}"`);
    setIsOpen(false);
    setNewPlan({
      name: "",
      sprint: "",
      start_date: new Date().toISOString().split("T")[0],
      end_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      project_id: "",
      release_id: "",
      status: "Planned",
    });
  };

  const handleSaveEditPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    await updateTestPlan(editingPlan.id, {
      name: editingPlan.name,
      sprint: editingPlan.sprint,
      start_date: editingPlan.start_date,
      end_date: editingPlan.end_date,
      status: editingPlan.status,
      release_id: editingPlan.release_id || null,
    });
    toast.success(`Updated test plan "${editingPlan.name}"`);
    setEditingPlan(null);
  };

  const managePlan = managePlanId ? testPlans.find((p) => p.id === managePlanId) : null;

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-7xl relative">

      {/* Manage Test Cases Dialog */}
      {managePlan && (
        <ManageTestCasesDialog
          planId={managePlan.id}
          planName={managePlan.name}
          projectId={managePlan.project_id ?? ""}
          open={!!managePlanId}
          onClose={() => setManagePlanId(null)}
        />
      )}

      {/* Edit Plan Dialog */}
      <Dialog open={!!editingPlan} onOpenChange={(v) => { if (!v) setEditingPlan(null); }}>
        <DialogContent className="sm:max-w-md rounded-3xl bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 p-6 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white">Edit Test Plan</DialogTitle>
          </DialogHeader>
          {editingPlan && (
            <form onSubmit={handleSaveEditPlan} className="space-y-4 pt-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Plan Name</label>
                <Input
                  value={editingPlan.name}
                  onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                  className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Sprint / Milestone</label>
                  <Input
                    value={editingPlan.sprint}
                    onChange={(e) => setEditingPlan({ ...editingPlan, sprint: e.target.value })}
                    className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Status</label>
                  <Select
                    value={editingPlan.status}
                    onValueChange={(v) => setEditingPlan({ ...editingPlan, status: v as TestPlanItem["status"] })}
                  >
                    <SelectTrigger className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Planned">Planned</SelectItem>
                      <SelectItem value="In Progress">In Progress</SelectItem>
                      <SelectItem value="Completed">Completed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Linked Release Version</label>
                <Select
                  value={editingPlan.release_id || "none"}
                  onValueChange={(v) => setEditingPlan({ ...editingPlan, release_id: v === "none" ? null : v })}
                >
                  <SelectTrigger className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11">
                    <SelectValue placeholder="No target release" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No target release</SelectItem>
                    {releases
                      .filter((r) => !editingPlan.project_id || !r.project_id || r.project_id === editingPlan.project_id)
                      .map((rel) => (
                        <SelectItem key={rel.id} value={rel.id}>
                          {rel.version} — {rel.title} ({rel.status})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Start Date</label>
                  <Input
                    type="date"
                    value={editingPlan.start_date}
                    onChange={(e) => setEditingPlan({ ...editingPlan, start_date: e.target.value })}
                    className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">End Date</label>
                  <Input
                    type="date"
                    value={editingPlan.end_date}
                    onChange={(e) => setEditingPlan({ ...editingPlan, end_date: e.target.value })}
                    className="rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 h-11 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                <Button type="button" variant="outline" onClick={() => setEditingPlan(null)} className="rounded-full text-xs font-bold">
                  Cancel
                </Button>
                <Button type="submit" className="rounded-full text-xs font-bold px-6">
                  Save Changes
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1 flex items-center gap-3">
            <Layers className="h-8 w-8 text-primary" /> Test Planning &amp; Strategy
          </h1>
          <p className="text-slate-500 dark:text-white/50 text-sm md:text-base">
            Create plans, group BDD test cases, track release versions, and monitor sprint execution status.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {projects.length > 0 && (
            <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
              <SelectTrigger className="w-48 h-10 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-full font-medium text-xs">
                <FolderGit2 className="mr-2 h-4 w-4 text-primary" />
                <SelectValue placeholder="Filter Project" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl">
                <SelectItem value="all" className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-bold">All Projects ({testPlans.length})</SelectItem>
                {projects.map((proj) => (
                  <SelectItem key={proj.id} value={proj.id} className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium">
                    {proj.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button className="rounded-full h-10 px-6 shadow-none hover:scale-105 transition-all flex items-center gap-2 font-semibold text-sm">
                <Plus className="h-4 w-4" /> Create Test Plan
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md rounded-3xl bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 p-6 shadow-2xl">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900 dark:text-white">New Test Plan</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreatePlan} className="space-y-4 pt-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Target Project</label>
                  <Select
                    value={newPlan.project_id || (projects[0]?.id ?? "")}
                    onValueChange={(v) => setNewPlan({ ...newPlan, project_id: v, release_id: "" })}
                  >
                    <SelectTrigger className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl h-11">
                      <SelectValue placeholder="Select Project" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl shadow-2xl">
                      {projects.map((proj) => (
                        <SelectItem key={proj.id} value={proj.id} className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium">
                          {proj.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Target Release */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Target Release Version <span className="font-normal opacity-60">(optional)</span></label>
                  <Select
                    value={newPlan.release_id || "none"}
                    onValueChange={(v) => setNewPlan({ ...newPlan, release_id: v === "none" ? "" : v })}
                  >
                    <SelectTrigger className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl h-11">
                      <Tag className="mr-2 h-3.5 w-3.5 text-primary/60" />
                      <SelectValue placeholder="No target release" />
                    </SelectTrigger>
                    <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl shadow-2xl">
                      <SelectItem value="none" className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium">No target release</SelectItem>
                      {releases
                        .filter((r) => !newPlan.project_id || !r.project_id || r.project_id === (newPlan.project_id || projects[0]?.id))
                        .map((rel) => (
                          <SelectItem key={rel.id} value={rel.id} className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium">
                            {rel.version} — {rel.title}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Plan Name</label>
                  <Input
                    placeholder="e.g. Sprint 44 Core Regression"
                    value={newPlan.name}
                    onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })}
                    className="rounded-xl border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white h-11"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Sprint / Milestone</label>
                    <Input
                      placeholder="e.g. Sprint 44"
                      value={newPlan.sprint}
                      onChange={(e) => setNewPlan({ ...newPlan, sprint: e.target.value })}
                      className="rounded-xl border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white h-11"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Initial Status</label>
                    <Select value={newPlan.status} onValueChange={(v) => setNewPlan({ ...newPlan, status: v as TestPlanItem["status"] })}>
                      <SelectTrigger className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-xl h-11">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Planned">Planned</SelectItem>
                        <SelectItem value="In Progress">In Progress</SelectItem>
                        <SelectItem value="Completed">Completed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-white/70">Start Date</label>
                    <Input
                      type="date"
                      value={newPlan.start_date}
                      onChange={(e) => setNewPlan({ ...newPlan, start_date: e.target.value })}
                      className="rounded-xl border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white h-11 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-600 dark:text-white/70">End Date</label>
                    <Input
                      type="date"
                      value={newPlan.end_date}
                      onChange={(e) => setNewPlan({ ...newPlan, end_date: e.target.value })}
                      className="rounded-xl border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white h-11 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                  <Button type="button" variant="outline" onClick={() => setIsOpen(false)} className="rounded-full border-slate-200 dark:border-white/10 text-xs font-bold">
                    Cancel
                  </Button>
                  <Button type="submit" className="rounded-full shadow-none text-xs font-bold px-6">
                    Create Plan
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 relative z-10">
        {[
          { label: "Total Plans", val: summary.total, cls: "text-slate-900 dark:text-white" },
          { label: "In Progress", val: summary.inProgress, cls: "text-primary" },
          { label: "Planned", val: summary.planned, cls: "text-amber-500" },
          { label: "Completed", val: summary.completed, cls: "text-green-500" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] px-4 py-3 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-white/40">{item.label}</span>
            <span className={`text-xl font-black font-mono ${item.cls}`}>{item.val}</span>
          </div>
        ))}
      </div>

      {/* Filters, Search & Sort */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 bg-white dark:bg-[#14120B] p-2 sm:px-4 rounded-2xl border border-slate-200 dark:border-white/10 shadow-none relative z-10">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search plans, sprints, or release versions..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 rounded-xl border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 text-sm focus-visible:ring-primary/20 text-slate-900 dark:text-white"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-2 lg:pb-0">
          <Filter className="h-4 w-4 text-slate-400 shrink-0 mx-1" />
          {["ALL", "IN PROGRESS", "PLANNED", "COMPLETED"].map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                filterStatus === status
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-slate-600 dark:text-white/60 hover:bg-slate-100 dark:hover:bg-white/5"
              }`}
            >
              {status}
            </button>
          ))}
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
            <SelectTrigger className="w-36 h-9 rounded-xl bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs font-semibold ml-1">
              <ArrowUpDown className="h-3.5 w-3.5 mr-1.5 text-slate-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="name">Plan Name (A-Z)</SelectItem>
              <SelectItem value="start_date">Start Date</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10">
        {filteredPlans.map((plan) => {
          const planProject = projects.find((p) => p.id === plan.project_id) || projects[0];
          const assignedIds: string[] = planTestCaseIds[plan.id] ?? plan.test_case_ids ?? [];
          const planCases = testCases.filter((t) => assignedIds.includes(t.id));

          const livePassed = planCases.filter((t) => t.status === "Passed").length;
          const liveFailed = planCases.filter((t) => t.status === "Failed").length;
          const liveUntested = planCases.filter((t) => t.status !== "Passed" && t.status !== "Failed").length;
          const liveTotal = planCases.length > 0 ? planCases.length : 1;
          const livePassPercent = planCases.length > 0 ? Math.round((livePassed / liveTotal) * 100) : 0;
          const liveFailPercent = planCases.length > 0 ? Math.round((liveFailed / liveTotal) * 100) : 0;
          const liveUntestedPercent = planCases.length > 0 ? Math.round((liveUntested / liveTotal) * 100) : 0;

          // Exact linked release (fallback to latest project release only if explicitly linked)
          const linkedRelease = plan.release_id
            ? releases.find((r) => r.id === plan.release_id)
            : null;

          const shownCases = planCases.slice(0, 3);
          const extraCount = Math.max(0, planCases.length - 3);

          return (
            <div
              key={plan.id}
              className="group bg-white dark:bg-[#14120B] p-6 rounded-3xl border border-slate-200 dark:border-white/10 shadow-none hover:border-primary/40 transition-colors flex flex-col justify-between relative overflow-hidden min-w-0"
            >
              <div className="min-w-0">
                {/* Top row: sprint badge + status */}
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="px-3 py-1 rounded-full text-xs font-extrabold tracking-wide bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-white/80 border border-slate-200 dark:border-white/10 max-w-full truncate">
                      <HighlightText text={plan.sprint} query={search} />
                    </span>
                    {(plan.start_date || plan.end_date) && (
                      <span className="flex items-center gap-1 text-[11px] font-mono text-slate-400 dark:text-white/40 whitespace-nowrap">
                        <Calendar className="h-3 w-3 shrink-0" /> {plan.start_date} → {plan.end_date}
                      </span>
                    )}
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1.5 shrink-0 ${statusClass(plan.status)}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${statusDot(plan.status)}`} />
                    {plan.status}
                  </span>
                </div>

                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-1 group-hover:text-primary transition-colors tracking-tight break-words">
                  <HighlightText text={plan.name} query={search} />
                </h3>
                <div className="text-xs text-primary/80 dark:text-primary/60 font-medium mb-2 flex items-center gap-1.5 truncate">
                  <FolderGit2 className="h-3.5 w-3.5 shrink-0" /> Project: {planProject?.name || "Default Project"}
                </div>

                {/* Linked Release Version */}
                <div className="flex items-center gap-1.5 mb-3 min-w-0">
                  <Tag className="h-3 w-3 text-purple-500 shrink-0" />
                  {linkedRelease ? (
                    <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 truncate">
                      Release <HighlightText text={linkedRelease.version} query={search} />: {linkedRelease.title} ({linkedRelease.status})
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-400 dark:text-white/30 italic">
                      No release linked — click Edit to assign a version
                    </span>
                  )}
                </div>

                {/* Grouped Test Cases mini-list */}
                <div className="mb-3 bg-slate-50/70 dark:bg-white/[0.02] p-3 rounded-2xl border border-slate-100 dark:border-white/5">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <ListChecks className="h-3.5 w-3.5 text-primary" />
                      <span className="text-xs font-bold text-slate-700 dark:text-white/70">
                        {planCases.length} Grouped Test Case{planCases.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <button
                      onClick={() => setManagePlanId(plan.id)}
                      className="text-[11px] font-bold text-primary hover:underline"
                    >
                      + Group Cases
                    </button>
                  </div>
                  {shownCases.length > 0 ? (
                    <ul className="space-y-1 ml-1">
                      {shownCases.map((tc) => (
                        <li key={tc.id} className="text-[11px] text-slate-600 dark:text-white/60 truncate flex items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tc.status === "Passed" ? "bg-green-500" : tc.status === "Failed" ? "bg-red-500" : "bg-slate-300 dark:bg-white/20"}`} />
                          {tc.title}
                        </li>
                      ))}
                      {extraCount > 0 && (
                        <li className="text-[11px] text-primary font-semibold ml-3">and {extraCount} more…</li>
                      )}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-400 dark:text-white/30 italic">
                      No test cases grouped yet — click "Manage Test Cases" below.
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap mb-4">
                  <span className="flex items-center gap-1.5 font-mono text-xs text-primary font-bold">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {planCases.length} Scenarios Mapped
                  </span>
                  {environments.filter((e) => !e.project_id || e.project_id === planProject?.id).slice(0, 2).map((env) => (
                    <span
                      key={env.id}
                      className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        env.status === "Healthy" ? "bg-green-500/10 text-green-600 border-green-500/20" :
                        env.status === "Degraded" ? "bg-red-500/10 text-red-500 border-red-500/20" :
                        "bg-blue-500/10 text-blue-500 border-blue-500/20"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${env.status === "Healthy" ? "bg-green-500" : env.status === "Degraded" ? "bg-red-500 animate-pulse" : "bg-blue-500 animate-pulse"}`} />
                      {env.name.length > 18 ? env.name.slice(0, 18) + "…" : env.name}: {env.status}
                    </span>
                  ))}
                </div>

                {/* Progress bar */}
                <div className="space-y-2 mb-5 font-mono">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-600 dark:text-white/70 font-sans font-bold">Execution Progress</span>
                    <span className="text-primary font-bold">{livePassPercent}% Passed</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden flex">
                    <div style={{ width: `${livePassPercent}%` }} className="bg-green-500 transition-all duration-500" />
                    <div style={{ width: `${liveFailPercent}%` }} className="bg-red-500 transition-all duration-500" />
                    <div style={{ width: `${liveUntestedPercent}%` }} className="bg-slate-300 dark:bg-white/20 transition-all duration-500" />
                  </div>
                </div>

                {/* Case counts breakdown */}
                <div className="grid grid-cols-3 gap-3 bg-slate-50/50 dark:bg-white/[0.02] p-3 rounded-2xl border border-slate-200 dark:border-white/10 mb-4 font-mono">
                  <div className="flex flex-col items-center p-2 rounded-xl bg-green-500/5 text-green-500 border border-green-500/10">
                    <CheckCircle2 className="h-4 w-4 mb-1" />
                    <span className="text-lg font-black">{livePassed}</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 font-sans">Passed</span>
                  </div>
                  <div className="flex flex-col items-center p-2 rounded-xl bg-red-500/5 text-red-500 border border-red-500/10">
                    <XCircle className="h-4 w-4 mb-1" />
                    <span className="text-lg font-black">{liveFailed}</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 font-sans">Failed</span>
                  </div>
                  <div className="flex flex-col items-center p-2 rounded-xl bg-slate-500/5 text-slate-500 dark:text-white/60 border border-slate-500/10">
                    <AlertCircle className="h-4 w-4 mb-1" />
                    <span className="text-lg font-black">{liveUntested}</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 font-sans">Untested</span>
                  </div>
                </div>
              </div>

              {/* Footer actions */}
              <div className="pt-4 border-t border-slate-100 dark:border-white/10 flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => setManagePlanId(plan.id)}
                    variant="outline"
                    size="sm"
                    className="flex-1 rounded-full border-primary/30 text-primary hover:bg-primary/10 font-bold text-xs gap-1.5 h-8"
                  >
                    <ListChecks className="h-3.5 w-3.5" /> Manage Test Cases
                  </Button>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="rounded-full border-slate-200 dark:border-white/10 text-xs font-bold gap-1 h-8 px-3">
                        Status <ChevronDown className="h-3 w-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl min-w-[160px]">
                      {(["Planned", "In Progress", "Completed"] as const).map((s) => (
                        <DropdownMenuItem
                          key={s}
                          onClick={async () => {
                            await updateTestPlanStatus(plan.id, s);
                            toast.success(`Plan status updated to ${s}`);
                          }}
                          className={`text-xs font-bold cursor-pointer focus:bg-slate-50 dark:focus:bg-white/10 ${plan.status === s ? "text-primary" : "text-slate-700 dark:text-white/80"}`}
                        >
                          <span className={`h-2 w-2 rounded-full mr-2 ${statusDot(s)}`} />
                          {s}
                          {plan.status === s && " ✓"}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400 dark:text-white/40 font-mono truncate max-w-[140px]">ID: {plan.id.slice(0, 8)}</span>
                  <div className="flex items-center gap-1">
                    <Button onClick={() => navigate({ to: "/app/test-cases" })} variant="ghost" size="sm" className="rounded-full hover:bg-primary/10 hover:text-primary font-bold text-xs gap-1">
                      View Repository <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                    <Button onClick={() => setEditingPlan(plan)} variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-primary/10 hover:text-primary text-slate-400" title="Edit plan">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      onClick={() => {
                        if (confirm(`Delete test plan "${plan.name}"?`)) {
                          deleteTestPlan(plan.id);
                          toast.success("Test plan deleted");
                        }
                      }}
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full hover:bg-red-500/10 hover:text-red-500 text-slate-400"
                      title="Delete plan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        {filteredPlans.length === 0 && (
          <div className="col-span-full p-16 text-center text-sm text-slate-500 dark:text-white/40 border border-slate-200 dark:border-white/10 rounded-3xl bg-white dark:bg-[#14120B] shadow-none">
            <Layers className="h-10 w-10 text-slate-300 dark:text-white/20 mx-auto mb-3" />
            <p>No test plans found for selected filters. Click "Create Test Plan" above to start one.</p>
          </div>
        )}
      </div>
    </div>
  );
}
