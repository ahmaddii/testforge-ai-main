import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Sparkles, FolderGit2, ShieldAlert, Copy, AlertTriangle, PlusCircle, Check,
  Trash2, Wand2, CheckCircle2, History, Loader2, ArrowRight, Gauge
} from "lucide-react";
import { GeminiIcon } from "@/components/gemini-icon";
import { useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";

export const Route = createFileRoute("/app/ai-review")({
  component: AIReviewPage,
  head: () => ({ meta: [{ title: "AI Test Review & Optimization — Speclane" }] }),
});

interface AIReviewRecord {
  id: string;
  project_id: string;
  quality_score: number;
  summary: string;
  reviewed_count: number;
  created_at: string;
  duplicates: Array<{
    primary_id: string;
    primary_title: string;
    duplicate_id: string;
    duplicate_title: string;
    similarity: number;
    reason: string;
  }>;
  quality_issues: Array<{
    test_case_id: string;
    title: string;
    score: number;
    severity: "High" | "Medium" | "Low";
    issues: string[];
  }>;
  missing_scenarios: Array<{
    module: string;
    title: string;
    steps: string;
    expected: string;
    type: "positive" | "negative" | "edge";
    priority: "High" | "Medium" | "Low";
    reason: string;
  }>;
  improvements: Array<{
    test_case_id: string;
    current_title: string;
    suggested_title: string;
    suggested_steps: string;
    suggested_expected: string;
    suggested_priority: "High" | "Medium" | "Low";
    rationale: string;
  }>;
}

type ReviewTab = "quality" | "duplicates" | "missing" | "improvements";

function AIReviewPage() {
  const { projects, testCases, requirements, fetchData, addTestCase } = useApp();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || "");
  const [reviews, setReviews] = useState<AIReviewRecord[]>([]);
  const [activeReview, setActiveReview] = useState<AIReviewRecord | null>(null);
  const [activeTab, setActiveTab] = useState<ReviewTab>("quality");
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Track applied actions
  const [removedDupIds, setRemovedDupIds] = useState<string[]>([]);
  const [addedMissingIdx, setAddedMissingIdx] = useState<number[]>([]);
  const [appliedImpIds, setAppliedImpIds] = useState<string[]>([]);

  useEffect(() => {
    fetchData();
    loadReviews();
  }, [fetchData]);

  useEffect(() => {
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const loadReviews = async () => {
    setLoadingHistory(true);
    try {
      const data = await api.get("/ai-review");
      const list = Array.isArray(data) ? data : [];
      setReviews(list);
      if (list.length > 0 && !activeReview) {
        setActiveReview(list[0]);
      }
    } catch {
      setReviews([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const projectReviews = useMemo(
    () => (selectedProjectId ? reviews.filter((r) => r.project_id === selectedProjectId) : reviews),
    [reviews, selectedProjectId]
  );

  const projectCasesCount = useMemo(
    () => testCases.filter((t) => t.project_id === selectedProjectId).length,
    [testCases, selectedProjectId]
  );

  const projectReqCount = useMemo(
    () => requirements.filter((r) => r.project_id === selectedProjectId).length,
    [requirements, selectedProjectId]
  );

  const handleRunReview = async () => {
    if (!selectedProjectId) {
      toast.error("Please select a project first");
      return;
    }
    setAnalyzing(true);
    setRemovedDupIds([]);
    setAddedMissingIdx([]);
    setAppliedImpIds([]);
    try {
      const result: AIReviewRecord = await api.post("/ai-review/analyze", {
        project_id: selectedProjectId,
      });
      setActiveReview(result);
      setReviews((prev) => [result, ...prev]);
      toast.success(`AI Review complete! Quality Score: ${result.quality_score}/100`);
    } catch (err: any) {
      toast.error(err?.error || err?.message || "AI Review failed");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRemoveDuplicate = async (duplicateId: string, title: string) => {
    try {
      await api.delete(`/test-cases/${duplicateId}`);
      setRemovedDupIds((prev) => [...prev, duplicateId]);
      await fetchData();
      toast.success(`Removed duplicate test case: "${title}"`);
    } catch {
      toast.error("Failed to remove duplicate test case");
    }
  };

  const handleAddMissingScenario = async (idx: number) => {
    if (!activeReview) return;
    const sc = activeReview.missing_scenarios[idx];
    if (!sc || addedMissingIdx.includes(idx)) return;
    await addTestCase({
      project_id: activeReview.project_id || selectedProjectId,
      module: sc.module || "AI Gap Coverage",
      title: sc.title,
      steps: sc.steps,
      expected: sc.expected,
      type: sc.type || "negative",
      priority: sc.priority || "High",
      status: "Pending",
      approval_status: "Draft",
    });
    setAddedMissingIdx((prev) => [...prev, idx]);
    toast.success(`Added missing scenario "${sc.title}" to Test Cases!`);
  };

  const handleApplyImprovement = async (imp: AIReviewRecord["improvements"][number]) => {
    if (appliedImpIds.includes(imp.test_case_id)) return;
    try {
      await api.patch(`/test-cases/${imp.test_case_id}`, {
        title: imp.suggested_title,
        steps: imp.suggested_steps,
        expected: imp.suggested_expected,
        priority: imp.suggested_priority,
      });
      setAppliedImpIds((prev) => [...prev, imp.test_case_id]);
      await fetchData();
      toast.success(`Applied AI optimization to "${imp.suggested_title}"`);
    } catch {
      toast.error("Failed to apply improvement (test case may have been deleted)");
    }
  };

  const scoreColor = (score: number) => {
    if (score >= 80) return "text-emerald-500";
    if (score >= 60) return "text-amber-500";
    return "text-red-500";
  };

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-7xl relative">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1 flex items-center gap-3">
            <Sparkles className="h-8 w-8 text-primary" /> AI Test Review &amp; Optimization
          </h1>
          <p className="text-slate-500 dark:text-white/50 text-sm md:text-base">
            Audit test suite quality, detect duplicate scenarios, identify missing coverage gaps, and apply Gemini AI improvements.
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <Select
            value={selectedProjectId}
            onValueChange={(val) => {
              setSelectedProjectId(val);
              const match = reviews.find((r) => r.project_id === val);
              setActiveReview(match || null);
            }}
          >
            <SelectTrigger className="w-52 h-11 rounded-full bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-xs font-semibold">
              <FolderGit2 className="mr-2 h-4 w-4 text-primary" />
              <SelectValue placeholder="Select Project" />
            </SelectTrigger>
            <SelectContent className="bg-white dark:bg-[#14120B] border-slate-200 dark:border-white/10 rounded-xl">
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            onClick={handleRunReview}
            disabled={analyzing || !selectedProjectId}
            className="rounded-full h-11 px-6 font-bold text-sm flex items-center gap-2 shadow-none"
          >
            {analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Analyzing Suite...
              </>
            ) : (
              <>
                <GeminiIcon className="h-4 w-4 object-contain" /> Run AI Review
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Scope Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-white/60">
          <span>
            Active Scope: <strong className="text-slate-900 dark:text-white">{projects.find((p) => p.id === selectedProjectId)?.name || "No project"}</strong>
          </span>
          <span>· <strong>{projectCasesCount}</strong> Test Cases</span>
          <span>· <strong>{projectReqCount}</strong> Requirements</span>
        </div>

        {projectReviews.length > 0 && (
          <div className="flex items-center gap-2">
            <History className="h-3.5 w-3.5 text-slate-400" />
            <Select
              value={activeReview?.id || ""}
              onValueChange={(id) => {
                const found = reviews.find((r) => r.id === id);
                if (found) setActiveReview(found);
              }}
            >
              <SelectTrigger className="h-8 w-56 rounded-full text-xs bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10">
                <SelectValue placeholder="Review History" />
              </SelectTrigger>
              <SelectContent>
                {projectReviews.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    Score {r.quality_score}/100 · {new Date(r.created_at).toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>

      {analyzing && (
        <div className="rounded-3xl border border-primary/30 bg-primary/5 p-10 text-center space-y-4">
          <div className="relative w-full max-w-md mx-auto h-1.5 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden">
            <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent animate-laser-h" />
          </div>
          <p className="text-sm font-bold text-primary flex items-center justify-center gap-2">
            <GeminiIcon className="h-4 w-4 animate-spin object-contain" />
            Gemini AI is auditing test quality, scanning for duplicates, and finding missing scenarios...
          </p>
        </div>
      )}

      {!analyzing && !activeReview && (
        <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] py-20 px-6 text-center space-y-4">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Sparkles className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white">
            {loadingHistory ? "Loading review history..." : "Ready to Audit Your Test Suite"}
          </h3>
          <p className="text-sm text-slate-500 dark:text-white/40 max-w-md mx-auto">
            Click <strong>Run AI Review</strong> above to score test quality, catch duplicate cases, uncover missing scenarios, and get 1-click AI improvements.
          </p>
        </div>
      )}

      {!analyzing && activeReview && (
        <div className="space-y-6">
          {/* Executive Summary + KPIs */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-2 rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-6 flex items-center gap-5">
              <div className="h-20 w-20 rounded-2xl bg-primary/10 border border-primary/20 flex flex-col items-center justify-center shrink-0">
                <span className={`text-3xl font-black font-mono ${scoreColor(activeReview.quality_score)}`}>
                  {activeReview.quality_score}
                </span>
                <span className="text-[10px] font-bold uppercase text-slate-400">/ 100</span>
              </div>
              <div className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <Gauge className="h-3.5 w-3.5" /> Suite Quality Score
                </div>
                <p className="text-xs text-slate-600 dark:text-white/60 leading-relaxed">
                  {activeReview.summary}
                </p>
              </div>
            </div>

            {[
              { label: "Quality Issues", val: activeReview.quality_issues.length, tab: "quality" as ReviewTab, cls: "text-amber-500" },
              { label: "Duplicates", val: activeReview.duplicates.length, tab: "duplicates" as ReviewTab, cls: "text-red-500" },
              { label: "Missing Scenarios", val: activeReview.missing_scenarios.length, tab: "missing" as ReviewTab, cls: "text-primary" },
            ].map((k) => (
              <button
                key={k.label}
                onClick={() => setActiveTab(k.tab)}
                className={`rounded-3xl border text-left p-5 transition-all bg-white dark:bg-[#14120B] ${
                  activeTab === k.tab ? "border-primary ring-1 ring-primary/30" : "border-slate-200 dark:border-white/10 hover:border-primary/40"
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-white/40">{k.label}</div>
                <div className={`text-3xl font-black font-mono mt-2 ${k.cls}`}>{k.val}</div>
                <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                  Inspect <ArrowRight className="h-3 w-3" />
                </div>
              </button>
            ))}
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-white/5 w-fit flex-wrap">
            {[
              { id: "quality" as ReviewTab, label: `Quality Analysis (${activeReview.quality_issues.length})`, icon: ShieldAlert },
              { id: "duplicates" as ReviewTab, label: `Duplicates (${activeReview.duplicates.length})`, icon: Copy },
              { id: "missing" as ReviewTab, label: `Missing Scenarios (${activeReview.missing_scenarios.length})`, icon: AlertTriangle },
              { id: "improvements" as ReviewTab, label: `AI Improvements (${activeReview.improvements.length})`, icon: Wand2 },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  activeTab === t.id
                    ? "bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-white/50 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab 1: Quality Analysis */}
          {activeTab === "quality" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeReview.quality_issues.length === 0 ? (
                <div className="col-span-full rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-10 text-center text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="h-8 w-8 mx-auto mb-2" /> All reviewed test cases meet quality standards!
                </div>
              ) : (
                activeReview.quality_issues.map((qi, idx) => (
                  <div key={idx} className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{qi.title}</h3>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant="outline" className={qi.severity === "High" ? "text-red-500 border-red-500/30" : qi.severity === "Medium" ? "text-amber-500 border-amber-500/30" : "text-slate-400"}>
                          {qi.severity}
                        </Badge>
                        <span className={`font-mono font-black text-sm ${scoreColor(qi.score)}`}>{qi.score}%</span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                      <div style={{ width: `${qi.score}%` }} className={`h-full ${qi.score >= 80 ? "bg-emerald-500" : qi.score >= 60 ? "bg-amber-500" : "bg-red-500"}`} />
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 dark:text-white/60">
                      {(qi.issues || []).map((iss, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-amber-500 mt-0.5">•</span> {iss}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Tab 2: Duplicate Detection */}
          {activeTab === "duplicates" && (
            <div className="space-y-4">
              {activeReview.duplicates.length === 0 ? (
                <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-10 text-center text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="h-8 w-8 mx-auto mb-2" /> No duplicate test cases detected!
                </div>
              ) : (
                activeReview.duplicates.map((dup, idx) => {
                  const removed = removedDupIds.includes(dup.duplicate_id);
                  return (
                    <div key={idx} className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge className="bg-red-500/15 text-red-500 border-red-500/30 font-mono">
                            {dup.similarity}% Similar
                          </Badge>
                          <span className="text-xs text-slate-500 dark:text-white/50">{dup.reason}</span>
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3 pt-1">
                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10">
                            <div className="text-[10px] font-bold uppercase text-emerald-500 mb-0.5">Keep (Primary)</div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">{dup.primary_title}</div>
                          </div>
                          <div className="p-3 rounded-xl bg-red-500/5 border border-red-500/20">
                            <div className="text-[10px] font-bold uppercase text-red-500 mb-0.5">Redundant Duplicate</div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">{dup.duplicate_title}</div>
                          </div>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant={removed ? "outline" : "destructive"}
                        disabled={removed}
                        onClick={() => handleRemoveDuplicate(dup.duplicate_id, dup.duplicate_title)}
                        className="rounded-full px-4 shrink-0"
                      >
                        {removed ? (
                          <><Check className="h-3.5 w-3.5 mr-1.5" /> Removed</>
                        ) : (
                          <><Trash2 className="h-3.5 w-3.5 mr-1.5" /> Remove Duplicate</>
                        )}
                      </Button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 3: Missing Scenarios */}
          {activeTab === "missing" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeReview.missing_scenarios.map((ms, idx) => {
                const added = addedMissingIdx.includes(idx);
                return (
                  <div key={idx} className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/10 text-primary">
                          {ms.module}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="outline" className="text-[10px] uppercase">{ms.type}</Badge>
                          <Badge variant="outline" className="text-[10px] uppercase">{ms.priority}</Badge>
                        </div>
                      </div>
                      <h3 className="font-bold text-sm text-slate-900 dark:text-white">{ms.title}</h3>
                      <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/5 border border-amber-500/20 rounded-xl p-2.5">
                        <strong>Gap:</strong> {ms.reason}
                      </p>
                      <pre className="text-[11px] font-mono text-slate-600 dark:text-white/60 bg-slate-50 dark:bg-white/[0.02] p-3 rounded-xl whitespace-pre-wrap">
                        {ms.steps}
                      </pre>
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                        Expected: {ms.expected}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={added}
                      onClick={() => handleAddMissingScenario(idx)}
                      className={`w-full rounded-full font-bold ${added ? "bg-emerald-500 text-white opacity-100" : ""}`}
                    >
                      {added ? (
                        <><Check className="h-4 w-4 mr-1.5" /> Added to Test Cases</>
                      ) : (
                        <><PlusCircle className="h-4 w-4 mr-1.5" /> Add Missing Test Case</>
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 4: AI Improvements */}
          {activeTab === "improvements" && (
            <div className="space-y-4">
              {activeReview.improvements.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-10 text-center text-sm text-slate-500">
                  No rewrite improvements needed for this suite.
                </div>
              ) : (
                activeReview.improvements.map((imp, idx) => {
                  const applied = appliedImpIds.includes(imp.test_case_id);
                  return (
                    <div key={idx} className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-[10px] font-bold uppercase text-slate-400">Current: {imp.current_title}</div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                            Suggested: {imp.suggested_title}
                          </h3>
                        </div>
                        <Button
                          size="sm"
                          disabled={applied}
                          onClick={() => handleApplyImprovement(imp)}
                          className={`rounded-full px-5 font-bold shrink-0 ${applied ? "bg-emerald-500 text-white opacity-100" : ""}`}
                        >
                          {applied ? (
                            <><Check className="h-4 w-4 mr-1.5" /> Improvement Applied</>
                          ) : (
                            <><Wand2 className="h-4 w-4 mr-1.5" /> Apply Improvement</>
                          )}
                        </Button>
                      </div>
                      <p className="text-xs text-primary bg-primary/5 border border-primary/20 rounded-xl p-3">
                        <strong>Why:</strong> {imp.rationale}
                      </p>
                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200 dark:border-white/10">
                          <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Optimized Steps</div>
                          <pre className="text-xs font-mono text-slate-700 dark:text-white/70 whitespace-pre-wrap">{imp.suggested_steps}</pre>
                        </div>
                        <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
                          <div className="text-[10px] font-bold uppercase text-emerald-500 mb-1">Optimized Expected Result · Priority: {imp.suggested_priority}</div>
                          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">{imp.suggested_expected}</p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

