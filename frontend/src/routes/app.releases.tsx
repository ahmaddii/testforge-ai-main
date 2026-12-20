import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Milestone,
  Calendar,
  Plus,
  Trash2,
  Download,
  Search,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useApp } from "@/lib/store";
import { HighlightText } from "@/components/highlight-text";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export const Route = createFileRoute("/app/releases")({
  component: ReleasesPage,
});

function formatDate(raw?: string) {
  if (!raw) return "TBD";
  const parsed = new Date(`${raw}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function ReleasesPage() {
  const releases = useApp((s) => s.releases);
  const fetchData = useApp((s) => s.fetchData);
  const signOffRelease = useApp((s) => s.signOffRelease);
  const addRelease = useApp((s) => s.addRelease);
  const updateRelease = useApp((s) => s.updateRelease);
  const deleteRelease = useApp((s) => s.deleteRelease);
  const defects = useApp((s) => s.defects);
  const executionRuns = useApp((s) => s.executionRuns);
  const projects = useApp((s) => s.projects);
  const testPlans = useApp((s) => s.testPlans);
  const planTestCaseIds = useApp((s) => s.planTestCaseIds);
  const testCases = useApp((s) => s.testCases);

  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [newRel, setNewRel] = useState({
    project_id: "",
    version: "",
    title: "",
    release_date: "",
  });
  const [editingRel, setEditingRel] = useState<{
    id: string;
    project_id: string;
    version: string;
    title: string;
    release_date: string;
  } | null>(null);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!newRel.project_id && projects.length > 0) {
      setNewRel((prev) => ({ ...prev, project_id: projects[0].id }));
    }
  }, [projects, newRel.project_id]);

  const enriched = useMemo(() => {
    return releases.map((rel) => {
      const linkedPlans = testPlans.filter((p) => p.release_id === rel.id);
      const linkedPlansCount = linkedPlans.length;

      const caseIdSet = new Set<string>();
      for (const plan of linkedPlans) {
        const ids: string[] = planTestCaseIds[plan.id] ?? plan.test_case_ids ?? [];
        ids.forEach((id) => caseIdSet.add(id));
      }
      const linkedCases = testCases.filter((tc) => caseIdSet.has(tc.id));
      const totalCases = linkedCases.length;
      const passedCount = linkedCases.filter((tc) => tc.status === "Passed").length;
      const failedCount = linkedCases.filter((tc) => tc.status === "Failed").length;
      const executedCount = passedCount + failedCount;

      const liveCoverage =
        totalCases > 0 ? Math.round((executedCount / totalCases) * 100) : 0;
      const passRate =
        totalCases > 0 ? Math.round((passedCount / totalCases) * 100) : 0;

      const project = rel.project_id
        ? projects.find((p) => p.id === rel.project_id)
        : undefined;

      // Scope blockers to linked test cases (or project if defect has no test_case_id)
      const activeBlockingDefects = defects.filter((d) => {
        const isActive = d.status === "Open" || d.status === "In Progress";
        const isBlocking = d.severity === "Critical" || d.severity === "Major";
        if (!isActive || !isBlocking) return false;
        if (d.test_case_id && caseIdSet.size > 0) {
          return caseIdSet.has(d.test_case_id);
        }
        return Boolean(rel.project_id && d.project_id === rel.project_id);
      });
      const liveBlockingBugs = activeBlockingDefects.length;

      // Scope execution runs strictly to the release's assigned project
      const liveRunsExecuted = rel.project_id
        ? executionRuns.filter((r) => r.project_id === rel.project_id).length
        : 0;

      const isSignedOff = rel.status === "Released";
      const finalReadiness = isSignedOff ? 100 : passRate;

      return {
        rel,
        project,
        linkedPlansCount,
        totalCases,
        passedCount,
        failedCount,
        passRate,
        liveBlockingBugs,
        liveRunsExecuted,
        liveCoverage,
        isSignedOff,
        finalReadiness,
      };
    });
  }, [
    releases,
    defects,
    executionRuns,
    projects,
    testPlans,
    planTestCaseIds,
    testCases,
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enriched;
    return enriched.filter(
      ({ rel, project }) =>
        rel.version.toLowerCase().includes(q) ||
        rel.title.toLowerCase().includes(q) ||
        (project?.name || "").toLowerCase().includes(q)
    );
  }, [enriched, search]);

  const summary = useMemo(
    () => ({
      total: enriched.length,
      ready: enriched.filter(
        (e) =>
          !e.isSignedOff &&
          e.linkedPlansCount > 0 &&
          e.liveBlockingBugs === 0 &&
          e.failedCount === 0
      ).length,
      atRisk: enriched.filter(
        (e) =>
          !e.isSignedOff &&
          (e.liveBlockingBugs > 0 || e.failedCount > 0)
      ).length,
      released: enriched.filter((e) => e.isSignedOff).length,
    }),
    [enriched]
  );

  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRel.version || !newRel.title) return;
    await addRelease({
      version: newRel.version.trim(),
      title: newRel.title.trim(),
      release_date: newRel.release_date,
      project_id: newRel.project_id || undefined,
    });
    setIsOpen(false);
    setNewRel({
      project_id: projects[0]?.id || "",
      version: "",
      title: "",
      release_date: "",
    });
  };

  const handleUpdateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRel || !editingRel.version.trim() || !editingRel.title.trim()) return;
    await updateRelease(editingRel.id, {
      project_id: editingRel.project_id || undefined,
      version: editingRel.version.trim(),
      title: editingRel.title.trim(),
      release_date: editingRel.release_date,
    });
    setEditingRel(null);
  };

  const downloadPDF = (item: (typeof enriched)[number]) => {
    const {
      rel,
      finalReadiness,
      liveRunsExecuted,
      liveBlockingBugs,
      liveCoverage,
      isSignedOff,
    } = item;
    const doc = new jsPDF();

    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42);
    doc.text(`Release Scorecard: ${rel.version}`, 14, 20);

    doc.setFontSize(14);
    doc.text(rel.title, 14, 30);

    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text(`Target Release Date: ${rel.release_date || "TBD"}`, 14, 40);

    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(`Pass Rate: ${finalReadiness}%`, 14, 55);
    doc.text(`Runs Executed: ${liveRunsExecuted}`, 14, 65);
    doc.text(`Open Defects: ${liveBlockingBugs}`, 14, 75);
    doc.text(`Executed Coverage: ${liveCoverage}%`, 14, 85);
    doc.text(
      `Status: ${isSignedOff ? "Signed Off & Deployed" : liveBlockingBugs > 0 ? "At Risk" : "Ready"}`,
      14,
      95
    );

    autoTable(doc, {
      startY: 105,
      head: [["Metric", "Value", "Status"]],
      body: [
        [
          "Pass Rate",
          `${finalReadiness}%`,
          finalReadiness >= 90
            ? "Excellent"
            : finalReadiness >= 70
              ? "Good"
              : "Needs Attention",
        ],
        [
          "Open Defects",
          liveBlockingBugs.toString(),
          liveBlockingBugs === 0 ? "Pass" : "Fail",
        ],
        ["Executed Coverage", `${liveCoverage}%`, liveCoverage >= 80 ? "Pass" : "Warning"],
      ],
    });

    doc.save(`${rel.version}-release-scorecard.pdf`);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <style>{`
        @media print {
          body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          * { color: #000 !important; text-shadow: none !important; }
          button { display: none !important; }
        }
      `}</style>

      {/* Clean open header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-white/10">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-white/45 mb-1.5">
            <Milestone className="h-3.5 w-3.5 text-primary" />
            <span>M3 · Release &amp; Version Tracking</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Releases
          </h1>
          <p className="text-sm text-slate-500 dark:text-white/50 mt-1">
            Track version milestones, defect counts, pass rates, and release sign-off status.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 dark:text-white/35 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search versions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-48 sm:w-56 h-9 pl-8 rounded-lg border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] text-sm"
            />
          </div>

          <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild>
              <Button className="h-9 px-4 rounded-lg shadow-none text-sm font-semibold gap-1.5 shrink-0">
                <Plus className="h-4 w-4" /> New Release
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md rounded-2xl glass-strong border-white/10 p-6 shadow-none">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold">
                  New Release Milestone
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreateRelease} className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                    Project
                  </label>
                  <Select
                    value={newRel.project_id}
                    onValueChange={(v) => setNewRel({ ...newRel, project_id: v })}
                  >
                    <SelectTrigger className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50">
                      <SelectValue placeholder="Select project" />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                    Version Tag
                  </label>
                  <Input
                    placeholder="e.g. v2.1.0-rc1"
                    value={newRel.version}
                    onChange={(e) =>
                      setNewRel({ ...newRel, version: e.target.value })
                    }
                    className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50 font-mono"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                    Milestone Title
                  </label>
                  <Input
                    placeholder="e.g. Q4 Production Launch"
                    value={newRel.title}
                    onChange={(e) =>
                      setNewRel({ ...newRel, title: e.target.value })
                    }
                    className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                    Target Release Date
                  </label>
                  <Input
                    type="date"
                    value={newRel.release_date}
                    onChange={(e) =>
                      setNewRel({ ...newRel, release_date: e.target.value })
                    }
                    className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50 font-mono"
                    required
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsOpen(false)}
                    className="rounded-lg"
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="rounded-lg shadow-none font-semibold">
                    Create Release
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Minimal summary stats row */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 dark:text-white/50">
        <span>
          <strong className="text-slate-900 dark:text-white font-semibold tabular-nums mr-1">
            {summary.total}
          </strong>
          Total
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          <strong className="text-slate-900 dark:text-white font-semibold tabular-nums">
            {summary.atRisk}
          </strong>
          At Risk
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
          <strong className="text-slate-900 dark:text-white font-semibold tabular-nums">
            {summary.ready}
          </strong>
          Ready
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <strong className="text-slate-900 dark:text-white font-semibold tabular-nums">
            {summary.released}
          </strong>
          Released
        </span>
      </div>

      {/* Release list — clean cards without nested box clutter */}
      <div className="divide-y divide-slate-200 dark:divide-white/[0.08] rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] overflow-hidden">
        {filtered.map((item) => {
          const {
            rel,
            project,
            linkedPlansCount,
            totalCases,
            passedCount,
            failedCount,
            liveBlockingBugs,
            liveRunsExecuted,
            liveCoverage,
            isSignedOff,
            finalReadiness,
          } = item;

          const hasPlans = linkedPlansCount > 0;
          const isAtRisk = !isSignedOff && (liveBlockingBugs > 0 || failedCount > 0);
          const statusLabel = isSignedOff
            ? "Released"
            : isAtRisk
              ? "At Risk"
              : !hasPlans
                ? "Unplanned"
                : "Ready";

          const statusDot = isSignedOff
            ? "bg-emerald-500"
            : isAtRisk
              ? "bg-red-500"
              : !hasPlans
                ? "bg-slate-400"
                : "bg-blue-500";

          const statusText = isSignedOff
            ? "text-emerald-600 dark:text-emerald-400"
            : isAtRisk
              ? "text-red-600 dark:text-red-400"
              : !hasPlans
                ? "text-slate-500 dark:text-white/45"
                : "text-blue-600 dark:text-blue-400";

          const barColor =
            !hasPlans && !isSignedOff
              ? "bg-slate-300 dark:bg-white/20"
              : finalReadiness >= 90
                ? "bg-emerald-500"
                : finalReadiness >= 70
                  ? "bg-amber-500"
                  : "bg-red-500";

          return (
            <div
              key={rel.id}
              className="p-5 sm:p-6 hover:bg-slate-50/70 dark:hover:bg-white/[0.015] transition-colors"
            >
              {/* Top row: version, title, date, status */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-white/80">
                      <HighlightText text={rel.version} query={search} />
                    </span>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight truncate">
                      <HighlightText text={rel.title} query={search} />
                    </h3>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-500 dark:text-white/45 flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {formatDate(rel.release_date)}
                    </span>
                    {project ? (
                      <>
                        <span className="opacity-40">·</span>
                        <span>{project.name}</span>
                      </>
                    ) : (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="italic">No project</span>
                      </>
                    )}
                    <span className="opacity-40">·</span>
                    <span>
                      {linkedPlansCount}{" "}
                      {linkedPlansCount === 1 ? "test plan" : "test plans"}
                    </span>
                    {totalCases > 0 && (
                      <>
                        <span className="opacity-40">·</span>
                        <span className="font-mono">
                          {passedCount}/{totalCases} passed
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${statusText}`}
                >
                  <span className={`h-2 w-2 rounded-full ${statusDot}`} />
                  {statusLabel}
                </div>
              </div>

              {/* Middle row: inline metrics + thin readiness bar */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                {/* Pass Rate bar */}
                <div className="md:col-span-5">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500 dark:text-white/50">
                      Pass Rate
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {finalReadiness}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                    <div
                      style={{ width: `${finalReadiness}%` }}
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    />
                  </div>
                </div>

                {/* Hairline-divided metrics */}
                <div className="md:col-span-4 flex items-center divide-x divide-slate-200 dark:divide-white/10">
                  <div className="pr-4">
                    <div className="text-sm font-semibold font-mono text-slate-900 dark:text-white tabular-nums">
                      {liveRunsExecuted}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-white/40">
                      {liveRunsExecuted === 1 ? "Run" : "Runs"}
                    </div>
                  </div>
                  <div className="px-4">
                    <div
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        liveBlockingBugs > 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {liveBlockingBugs}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-white/40">
                      {liveBlockingBugs === 1 ? "Defect" : "Defects"}
                    </div>
                  </div>
                  <div className="pl-4">
                    <div
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        totalCases > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400 dark:text-white/35"
                      }`}
                    >
                      {totalCases > 0 ? `${liveCoverage}%` : "—"}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-white/40">
                      Executed
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="md:col-span-3 flex items-center md:justify-end gap-1.5">
                  <Button
                    onClick={() => downloadPDF(item)}
                    variant="ghost"
                    size="icon"
                    title="Export PDF Scorecard"
                    className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    onClick={() =>
                      setEditingRel({
                        id: rel.id,
                        project_id: rel.project_id || "",
                        version: rel.version || "",
                        title: rel.title || "",
                        release_date: rel.release_date || "",
                      })
                    }
                    variant="ghost"
                    size="icon"
                    title="Edit release"
                    className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    onClick={() => deleteRelease(rel.id)}
                    variant="ghost"
                    size="icon"
                    title="Delete release"
                    className="h-8 w-8 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                  {!isSignedOff ? (
                    <Button
                      onClick={() => signOffRelease(rel.id)}
                      disabled={liveBlockingBugs > 0 || failedCount > 0}
                      title={
                        liveBlockingBugs > 0
                          ? "Resolve open defects before signing off"
                          : failedCount > 0
                            ? "Fix failed test cases before signing off"
                            : "Sign off release"
                      }
                      size="sm"
                      className="h-8 px-3.5 rounded-lg shadow-none text-xs font-semibold ml-1"
                    >
                      Sign Off
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 ml-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Signed off
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-white/70">
              No release milestones yet
            </p>
            <p className="text-xs text-slate-400 dark:text-white/40 mt-1">
              Click <span className="font-medium">New Release</span> to register your first version milestone.
            </p>
          </div>
        )}
      </div>

      {/* Edit Release Dialog */}
      <Dialog open={!!editingRel} onOpenChange={(open) => !open && setEditingRel(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl glass-strong border-white/10 p-6 shadow-none">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              Edit Release Milestone
            </DialogTitle>
          </DialogHeader>
          {editingRel && (
            <form onSubmit={handleUpdateRelease} className="space-y-4 pt-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                  Project
                </label>
                <Select
                  value={editingRel.project_id}
                  onValueChange={(v) =>
                    setEditingRel({ ...editingRel, project_id: v })
                  }
                >
                  <SelectTrigger className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50">
                    <SelectValue placeholder="Select project" />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                  Version Tag
                </label>
                <Input
                  value={editingRel.version}
                  onChange={(e) =>
                    setEditingRel({ ...editingRel, version: e.target.value })
                  }
                  className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50 font-mono"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                  Milestone Title
                </label>
                <Input
                  value={editingRel.title}
                  onChange={(e) =>
                    setEditingRel({ ...editingRel, title: e.target.value })
                  }
                  className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-white/70">
                  Target Release Date
                </label>
                <Input
                  type="date"
                  value={editingRel.release_date}
                  onChange={(e) =>
                    setEditingRel({ ...editingRel, release_date: e.target.value })
                  }
                  className="rounded-lg border-slate-200 dark:border-white/10 bg-background/50 font-mono"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingRel(null)}
                  className="rounded-lg"
                >
                  Cancel
                </Button>
                <Button type="submit" className="rounded-lg shadow-none font-semibold">
                  Save Changes
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
