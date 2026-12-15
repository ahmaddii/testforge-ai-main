import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import {
  Wand2,
  CheckCircle2,
  FileText,
  PlusCircle,
  Check,
  FolderGit2,
  Github,
  BookOpen,
  Layers,
  Pencil,
  Save,
  X,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronUp,
  Trash2,
} from "lucide-react";
import { GeminiIcon } from "@/components/gemini-icon";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useApp, type TestType } from "@/lib/store";
import {
  useAIGeneratorStore,
  type GeneratedCase,
  type BDDScenario,
} from "@/lib/ai-generator-store";
import { toast } from "sonner";
import GrayAgent from "./Gray-agent";

export const Route = createFileRoute("/app/ai-generator")({
  component: AIGeneratorPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function stepsToGherkin(module: string, title: string, steps: string[], expected: string): string {
  const stepText = steps.join(" ").replace(/\d+\.\s*/g, " ").trim();
  const parts = steps.filter(Boolean);
  const given = parts.length > 0 ? parts[0].replace(/^\d+\.\s*/, "") : "the system is ready";
  const whenParts = parts.slice(1, parts.length > 2 ? parts.length - 1 : undefined);
  const when =
    whenParts.length > 0
      ? whenParts.map((s) => s.replace(/^\d+\.\s*/, "")).join(" and ")
      : stepText || "the user performs the action";
  const then = expected || "the expected result is observed";

  return `Feature: ${module}\n  Scenario: ${title}\n    Given ${given}\n    When ${when}\n    Then ${then}`;
}

function parseGherkinToCase(gherkin: string, fallbackModule: string, fallbackTitle: string) {
  const featureMatch = gherkin.match(/Feature:\s*(.+)/i);
  const scenarioMatch = gherkin.match(/Scenario:\s*(.+)/i);
  const givenMatch = gherkin.match(/Given\s+(.+)/i);
  const whenMatch = gherkin.match(/When\s+(.+)/i);
  const thenMatch = gherkin.match(/Then\s+(.+)/i);

  const module = featureMatch?.[1]?.trim() || fallbackModule || "BDD Feature";
  const title = scenarioMatch?.[1]?.trim() || fallbackTitle || "BDD Scenario";
  const given = givenMatch?.[1]?.trim() || "";
  const when = whenMatch?.[1]?.trim() || "";
  const expected = thenMatch?.[1]?.trim() || "Expected BDD outcome verified";

  const stepLines: string[] = [];
  if (given) stepLines.push(`Given: ${given}`);
  if (when) stepLines.push(`When: ${when}`);

  return {
    module,
    title,
    steps: stepLines.length > 0 ? stepLines.join("\n") : gherkin,
    expected,
  };
}

function priorityColor(p: string) {
  if (p === "High") return "bg-red-500/10 text-red-500 border border-red-500/20";
  if (p === "Medium") return "bg-amber-500/10 text-amber-500 border border-amber-500/20";
  return "bg-green-500/10 text-green-500 border border-green-500/20";
}

function typeColor(t: string) {
  if (t === "negative") return "bg-red-500/10 text-red-500 border border-red-500/20";
  if (t === "edge") return "bg-amber-500/10 text-amber-500 border border-amber-500/20";
  return "bg-emerald-500/10 text-emerald-500 border border-emerald-500/20";
}

// ── Gherkin Viewer ────────────────────────────────────────────────────────────

function GherkinBlock({ gherkin }: { gherkin: string }) {
  return (
    <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words text-slate-700 dark:text-white/80 bg-slate-50 dark:bg-white/[0.03] p-4 rounded-2xl border border-slate-200 dark:border-white/10 overflow-x-auto">
      {gherkin.split("\n").map((line, i) => {
        const kw = line.trim().split(" ")[0];
        const isKeyword = ["Feature:", "Scenario:", "Given", "When", "Then", "And", "But"].includes(kw);
        return (
          <span key={i} className={isKeyword ? "text-primary font-bold" : ""}>
            {line}
            {"\n"}
          </span>
        );
      })}
    </pre>
  );
}

// ── Inline editor for a single generated test case ───────────────────────────

function EditableTestCard({
  item,
  isSaved,
  onUpdate,
  onSave,
  onDiscard,
}: {
  item: GeneratedCase;
  isSaved: boolean;
  onUpdate: (updated: GeneratedCase) => void;
  onSave: (item: GeneratedCase) => void;
  onDiscard: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [moduleName, setModuleName] = useState(item.module);
  const [priority, setPriority] = useState<"High" | "Medium" | "Low">(item.priority);
  const [type, setType] = useState<TestType>(item.type);
  const [steps, setSteps] = useState(item.steps.join("\n"));
  const [expected, setExpected] = useState(item.expected);
  const [showGherkin, setShowGherkin] = useState(false);

  const derivedGherkin =
    item.gherkin || stepsToGherkin(moduleName, title, steps.split("\n"), expected);

  function handleApplyEdits() {
    const updated: GeneratedCase = {
      ...item,
      title: title.trim() || item.title,
      module: moduleName.trim() || item.module,
      priority,
      type,
      steps: steps.split("\n").filter(Boolean),
      expected: expected.trim() || item.expected,
      gherkin: stepsToGherkin(
        moduleName.trim() || item.module,
        title.trim() || item.title,
        steps.split("\n").filter(Boolean),
        expected.trim() || item.expected
      ),
    };
    onUpdate(updated);
    setEditing(false);
    toast.success("Refinements applied");
  }

  return (
    <div className="bg-white dark:bg-[#14120B] p-6 rounded-3xl border border-slate-200 dark:border-white/10 shadow-none flex flex-col justify-between relative overflow-hidden group hover:border-primary/40 transition-all">
      {/* Header badges */}
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold tracking-wider bg-primary/10 text-primary uppercase truncate max-w-[160px]">
          {moduleName}
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${typeColor(type)}`}>
            {type}
          </span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${priorityColor(priority)}`}>
            {priority}
          </span>
        </div>
      </div>

      {editing ? (
        /* ── Edit mode ── */
        <div className="space-y-3 mb-4">
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
              Title
            </label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-xl text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
                Module
              </label>
              <Input
                value={moduleName}
                onChange={(e) => setModuleName(e.target.value)}
                className="rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
                Type
              </label>
              <Select value={type} onValueChange={(v) => setType(v as TestType)}>
                <SelectTrigger className="rounded-xl text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="positive">Positive</SelectItem>
                  <SelectItem value="negative">Negative</SelectItem>
                  <SelectItem value="edge">Edge</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
                Priority
              </label>
              <Select value={priority} onValueChange={(v) => setPriority(v as "High" | "Medium" | "Low")}>
                <SelectTrigger className="rounded-xl text-xs h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="High">High</SelectItem>
                  <SelectItem value="Medium">Medium</SelectItem>
                  <SelectItem value="Low">Low</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
              Steps (one per line)
            </label>
            <Textarea
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
              rows={4}
              className="rounded-xl text-xs font-mono"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 dark:text-white/40 tracking-wider mb-1 block">
              Expected Outcome
            </label>
            <Input
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              className="rounded-xl text-sm"
            />
          </div>
          <div className="flex gap-2 pt-1">
            <Button size="sm" onClick={handleApplyEdits} className="rounded-full flex gap-1 items-center text-xs">
              <Save className="h-3.5 w-3.5" /> Apply Refinements
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setTitle(item.title);
                setModuleName(item.module);
                setPriority(item.priority);
                setType(item.type);
                setSteps(item.steps.join("\n"));
                setExpected(item.expected);
                setEditing(false);
              }}
              className="rounded-full text-xs"
            >
              <X className="h-3.5 w-3.5 mr-1" /> Cancel
            </Button>
          </div>
        </div>
      ) : (
        /* ── View mode ── */
        <div>
          <div className="flex items-start justify-between gap-2 mb-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight leading-snug">
              {title}
            </h3>
            <div className="flex items-center gap-1 shrink-0 mt-0.5">
              {!isSaved && (
                <>
                  <button
                    onClick={() => setEditing(true)}
                    className="p-1 text-slate-400 hover:text-primary transition-colors"
                    title="Refine before saving"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => onDiscard(item.id)}
                    className="p-1 text-slate-400 hover:text-red-500 transition-colors"
                    title="Discard generated case"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Steps */}
          <div className="space-y-1.5 mb-4 text-xs bg-slate-50/50 dark:bg-white/[0.02] p-3 rounded-2xl border border-slate-200 dark:border-white/10 font-mono">
            <div className="text-[10px] text-slate-400 dark:text-white/40 uppercase font-bold tracking-wider mb-1">
              Execution Steps:
            </div>
            {steps.split("\n").filter(Boolean).map((step, sIdx) => (
              <div key={sIdx} className="text-slate-600 dark:text-white/70 flex items-start gap-1.5">
                <span className="text-primary font-bold">{sIdx + 1}.</span> {step.replace(/^\d+\.\s*/, "")}
              </div>
            ))}
          </div>

          {/* Expected */}
          <div className="text-xs mb-3">
            <div className="text-[10px] text-slate-400 dark:text-white/40 uppercase font-bold tracking-wider mb-1 font-mono">
              Expected Outcome:
            </div>
            <div className="text-green-600 dark:text-green-400 font-semibold flex items-start gap-1.5 bg-green-500/5 p-2.5 rounded-xl border border-green-500/10">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> {expected}
            </div>
          </div>

          {/* Gherkin toggle */}
          <button
            className="text-[11px] text-primary flex items-center gap-1 mb-3 hover:underline"
            onClick={() => setShowGherkin((v) => !v)}
          >
            {showGherkin ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {showGherkin ? "Hide" : "Show"} BDD Gherkin
          </button>

          {showGherkin && <GherkinBlock gherkin={derivedGherkin} />}
        </div>
      )}

      {/* Save to suite button */}
      {!editing && (
        <Button
          onClick={() =>
            onSave({
              ...item,
              title,
              module: moduleName,
              priority,
              type,
              steps: steps.split("\n").filter(Boolean),
              expected,
            })
          }
          disabled={isSaved}
          className={`w-full mt-4 rounded-full h-10 font-bold flex items-center justify-center gap-2 ${
            isSaved ? "bg-green-500 text-white opacity-100" : "shadow-none hover:scale-[1.02]"
          }`}
        >
          {isSaved ? (
            <>
              <Check className="h-4 w-4" /> Saved to Repository
            </>
          ) : (
            <>
              <PlusCircle className="h-4 w-4" /> Save Test Case
            </>
          )}
        </Button>
      )}
    </div>
  );
}

// ── Editable BDD Scenario Card ────────────────────────────────────────────────

function EditableBDDCard({
  scenario,
  index,
  isSaved,
  onSaveAsTestCase,
  onUpdate,
}: {
  scenario: BDDScenario;
  index: number;
  isSaved: boolean;
  onSaveAsTestCase: (scenario: BDDScenario) => void;
  onUpdate: (updated: BDDScenario) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(scenario.title);
  const [gherkin, setGherkin] = useState(scenario.gherkin);

  const handleApply = () => {
    onUpdate({ ...scenario, title: title.trim() || scenario.title, gherkin });
    setEditing(false);
    toast.success("BDD scenario refined");
  };

  return (
    <div className="bg-white dark:bg-[#14120B] rounded-3xl border border-slate-200 dark:border-white/10 overflow-hidden hover:border-primary/40 transition-all">
      <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-slate-100 dark:border-white/5 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-primary/10 text-primary">
            Scenario {index + 1}
          </span>
          <span className="text-sm font-bold text-slate-900 dark:text-white">{title}</span>
        </div>
        <div className="flex items-center gap-2">
          {!editing && !isSaved && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEditing(true)}
              className="rounded-full h-8 px-3 text-xs font-semibold text-slate-500 hover:text-primary"
            >
              <Pencil className="h-3.5 w-3.5 mr-1" /> Refine
            </Button>
          )}
          <Button
            size="sm"
            disabled={isSaved}
            onClick={() => onSaveAsTestCase({ ...scenario, title, gherkin })}
            className={`rounded-full h-8 px-4 text-xs font-bold flex items-center gap-1.5 ${
              isSaved ? "bg-green-500 text-white opacity-100" : ""
            }`}
          >
            {isSaved ? (
              <>
                <Check className="h-3.5 w-3.5" /> Saved to Repository
              </>
            ) : (
              <>
                <PlusCircle className="h-3.5 w-3.5" /> Save to Repository
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="p-5">
        {editing ? (
          <div className="space-y-3">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Scenario title"
              className="rounded-xl text-sm font-semibold"
            />
            <Textarea
              value={gherkin}
              onChange={(e) => setGherkin(e.target.value)}
              rows={6}
              className="rounded-xl font-mono text-xs"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleApply} className="rounded-full text-xs">
                <Save className="h-3.5 w-3.5 mr-1" /> Apply
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} className="rounded-full text-xs">
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <GherkinBlock gherkin={gherkin} />
        )}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

function AIGeneratorPage() {
  const requirements = useApp((s) => s.requirements);
  const projects = useApp((s) => s.projects);
  const fetchData = useApp((s) => s.fetchData);
  const addTestCase = useApp((s) => s.addTestCase);
  const addBDDScenario = useApp((s) => s.addBDDScenario);

  const selectedProjectId = useAIGeneratorStore((s) => s.selectedProjectId);
  const selectedReq = useAIGeneratorStore((s) => s.selectedReq);
  const customPrompt = useAIGeneratorStore((s) => s.customPrompt);
  const generating = useAIGeneratorStore((s) => s.generating);
  const generatingBDD = useAIGeneratorStore((s) => s.generatingBDD);
  const results = useAIGeneratorStore((s) => s.results);
  const bddScenarios = useAIGeneratorStore((s) => s.bddScenarios);
  const bddFeature = useAIGeneratorStore((s) => s.bddFeature);
  const savedIds = useAIGeneratorStore((s) => s.savedIds);
  const savedBddIds = useAIGeneratorStore((s) => s.savedBddIds);
  const activeTab = useAIGeneratorStore((s) => s.activeTab);
  const limitError = useAIGeneratorStore((s) => s.limitError);
  const githubContextFetched = useAIGeneratorStore((s) => s.githubContextFetched);
  const fetchedRepoName = useAIGeneratorStore((s) => s.fetchedRepoName);
  const githubFiles = useAIGeneratorStore((s) => s.githubFiles);
  const githubTotalChars = useAIGeneratorStore((s) => s.githubTotalChars);
  const [showGithubProof, setShowGithubProof] = useState(true);
  const [previewFilePath, setPreviewFilePath] = useState<string | null>(null);

  const setSelectedProjectId = useAIGeneratorStore((s) => s.setSelectedProjectId);
  const setSelectedReq = useAIGeneratorStore((s) => s.setSelectedReq);
  const setCustomPrompt = useAIGeneratorStore((s) => s.setCustomPrompt);
  const setActiveTab = useAIGeneratorStore((s) => s.setActiveTab);
  const setGithubContextFetched = useAIGeneratorStore((s) => s.setGithubContextFetched);
  const updateResult = useAIGeneratorStore((s) => s.updateResult);
  const discardResult = useAIGeneratorStore((s) => s.discardResult);
  const markSavedId = useAIGeneratorStore((s) => s.markSavedId);
  const updateBddScenario = useAIGeneratorStore((s) => s.updateBddScenario);
  const markSavedBddId = useAIGeneratorStore((s) => s.markSavedBddId);
  const handleGenerate = useAIGeneratorStore((s) => s.generateTestCases);
  const handleGenerateBDD = useAIGeneratorStore((s) => s.generateBDDScenarios);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId, setSelectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId),
    [projects, selectedProjectId]
  );

  const hasGithubRepo = !!(selectedProject?.repo_url?.trim());

  const filteredRequirements = useMemo(() => {
    return selectedProjectId
      ? requirements.filter((r) => r.project_id === selectedProjectId)
      : requirements;
  }, [requirements, selectedProjectId]);

  const selectedRequirement = useMemo(
    () => requirements.find((r) => r.id === selectedReq),
    [requirements, selectedReq]
  );

  // ── Save & Refine handlers ───────────────────────────────────────────────

  const handleSaveToSuite = async (item: GeneratedCase) => {
    if (savedIds.includes(item.id)) return;
    await addTestCase({
      project_id: item.project_id || selectedProjectId || projects[0]?.id,
      title: item.title,
      module: item.module,
      type: item.type,
      priority: item.priority,
      steps: item.steps.join("\n"),
      expected: item.expected,
      status: "Pending",
      approval_status: "Draft",
    });
    markSavedId(item.id);
    toast.success(`Saved "${item.title}" to Test Case Repository!`);
  };

  const handleUpdateDraft = (updated: GeneratedCase) => {
    updateResult(updated);
  };

  const handleDiscardDraft = (id: string) => {
    discardResult(id);
    toast.info("Discarded generated case");
  };

  const handleSaveAll = async () => {
    const unsaved = results.filter((r) => !savedIds.includes(r.id));
    if (unsaved.length === 0) {
      toast.info("All cases are already saved.");
      return;
    }
    for (const item of unsaved) {
      await handleSaveToSuite(item);
    }
    toast.success(`Saved ${unsaved.length} test cases to repository!`);
  };

  const handleSaveBDDScenario = async (scenario: BDDScenario) => {
    if (savedBddIds.includes(scenario.id)) return true;
    const parsed = parseGherkinToCase(scenario.gherkin, bddFeature || selectedRequirement?.title || "BDD Feature", scenario.title);
    const givenMatch = scenario.gherkin.match(/Given\s+(.+)/i);
    const whenMatch = scenario.gherkin.match(/When\s+(.+)/i);
    const thenMatch = scenario.gherkin.match(/Then\s+(.+)/i);

    const saved = await addBDDScenario({
      project_id: selectedProjectId || projects[0]?.id,
      feature: parsed.module,
      title: parsed.title,
      gherkin: scenario.gherkin,
      given: givenMatch?.[1]?.trim() || "",
      when: whenMatch?.[1]?.trim() || "",
      then: thenMatch?.[1]?.trim() || parsed.expected,
      priority: "High",
      status: "Pending",
      approval_status: "Draft",
    });
    if (!saved) {
      toast.error("Failed to save BDD scenario — make sure backend server is restarted on port 3001.");
      return false;
    }
    markSavedBddId(scenario.id);
    toast.success(`Saved "${parsed.title}" to BDD Scenarios!`);
    return true;
  };

  const handleSaveAllBDD = async () => {
    const unsaved = bddScenarios.filter((s) => !savedBddIds.includes(s.id));
    if (unsaved.length === 0) {
      toast.info("All BDD scenarios are already saved.");
      return;
    }
    let savedCount = 0;
    for (const sc of unsaved) {
      const ok = await handleSaveBDDScenario(sc);
      if (ok) savedCount++;
    }
    if (savedCount > 0) {
      toast.success(`Saved ${savedCount} BDD scenario${savedCount === 1 ? "" : "s"}! Open "BDD Scenarios" in the sidebar to view them.`);
    }
  };

  // ── UI ───────────────────────────────────────────────────────────────────

  const isLoading = generating || generatingBDD;

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-8 max-w-7xl relative min-h-[calc(100vh-80px)]">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1 flex items-center gap-3">
            <GrayAgent size={32} color="#2A8BF3" eyeColor="#ffffff" /> Autonomous AI Test Generator
          </h1>
          <p className="text-slate-500 dark:text-white/50 text-sm md:text-base">
            Analyze requirements & GitHub source code with Google Gemini to synthesize, review, and refine BDD test cases.
          </p>
        </div>
      </div>

      {/* ── Generator Form Card ── */}
      <div className="bg-white dark:bg-[#14120B] p-8 rounded-3xl border border-slate-200 dark:border-white/10 shadow-none space-y-6 relative z-10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Project Selector */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-white/80 uppercase tracking-wider flex items-center gap-1.5">
              <FolderGit2 className="h-4 w-4 text-primary" /> Select Project
            </label>
            <Select
              value={selectedProjectId}
              onValueChange={(val) => {
                setSelectedProjectId(val);
                setSelectedReq("");
                setGithubContextFetched(null);
              }}
            >
              <SelectTrigger className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 text-slate-900 dark:text-white text-sm font-semibold shadow-sm">
                <SelectValue placeholder="Choose Project" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-2xl shadow-2xl z-50">
                {projects.map((p) => (
                  <SelectItem
                    key={p.id}
                    value={p.id}
                    className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium py-2.5"
                  >
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* GitHub Source-Code Context status chip */}
            <div
              className={`flex items-center gap-1.5 text-[11px] font-semibold mt-1 px-2.5 py-1 rounded-full w-fit max-w-full truncate ${
                hasGithubRepo
                  ? "bg-green-500/10 text-green-600 dark:text-green-400"
                  : "bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-white/40"
              }`}
            >
              <Github className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {hasGithubRepo
                  ? fetchedRepoName || selectedProject?.repo_url?.replace(/^https?:\/\/(www\.)?github\.com\//, "")
                  : "No GitHub repo linked"}
              </span>
              {githubContextFetched === true && (
                <span className="ml-1 text-blue-500 shrink-0">(context fetched ✓)</span>
              )}
            </div>
          </div>

          {/* Requirement Selector */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-white/80 uppercase tracking-wider flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-primary" /> Select Requirement
            </label>
            <Select
              value={selectedReq}
              onValueChange={(val) => {
                setSelectedReq(val);
                setCustomPrompt("");
                const reqObj = requirements.find((r) => r.id === val);
                if (reqObj?.project_id) {
                  setSelectedProjectId(reqObj.project_id);
                }
              }}
            >
              <SelectTrigger className="w-full h-12 px-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 text-slate-900 dark:text-white text-sm font-semibold shadow-sm">
                <SelectValue placeholder="Choose Requirement" />
              </SelectTrigger>
              <SelectContent className="bg-white dark:bg-[#14120B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-2xl shadow-2xl z-50 max-h-80">
                <SelectItem value="ALL" className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-bold py-3">
                  All Project Requirements ({filteredRequirements.length})
                </SelectItem>
                {filteredRequirements.map((r) => (
                  <SelectItem
                    key={r.id}
                    value={r.id}
                    className="focus:bg-slate-50 dark:focus:bg-white/10 text-xs font-medium py-2.5"
                  >
                    {r.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Custom Prompt */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-700 dark:text-white/80 uppercase tracking-wider flex items-center gap-1.5">
              <GeminiIcon className="h-4 w-4 object-contain" /> Or Custom User Story
            </label>
            <Input
              placeholder="e.g. As a shopper, I want to checkout..."
              value={customPrompt}
              onChange={(e) => {
                setCustomPrompt(e.target.value);
                setSelectedReq("");
              }}
              className="h-12 rounded-2xl border-slate-200 dark:border-white/10 bg-slate-50/50 dark:bg-white/5 px-4 font-medium text-sm text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* ── Requirement Analysis Card ── */}
        {selectedRequirement && selectedReq !== "ALL" && (
          <div className="mt-2 p-4 rounded-2xl border border-primary/20 bg-primary/5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-primary uppercase tracking-wider">
              <Info className="h-3.5 w-3.5" /> Requirement Analysis
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {selectedRequirement.title}
            </div>
            <p className="text-xs text-slate-600 dark:text-white/60 leading-relaxed">
              {selectedRequirement.description}
            </p>
            <div className="flex gap-3 mt-1 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${priorityColor(selectedRequirement.priority)}`}>
                Priority: {selectedRequirement.priority}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-white/60">
                Status: {selectedRequirement.status}
              </span>
            </div>
          </div>
        )}

        {selectedReq === "ALL" && (
          <div className="mt-2 p-4 rounded-2xl border border-primary/20 bg-primary/5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-primary uppercase tracking-wider">
              <Info className="h-3.5 w-3.5" /> Full Project Requirement Analysis
            </div>
            <p className="text-xs text-slate-600 dark:text-white/60">
              Analyzing <span className="font-bold text-slate-900 dark:text-white">{filteredRequirements.length}</span> requirement{filteredRequirements.length === 1 ? "" : "s"}
              {hasGithubRepo ? " combined with live GitHub repository source-code context." : " in this project."}
            </p>
          </div>
        )}

        {/* ── Action Bar ── */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pt-4 border-t border-slate-200 dark:border-white/10 gap-4">
          <div className="text-xs text-slate-500 dark:text-white/50">
            Powered by Gemini Advanced Synthesis Engine ·{" "}
            <span className="font-mono text-primary font-bold">gemini-3.5-flash</span>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {/* BDD Scenarios button */}
            <Button
              onClick={handleGenerateBDD}
              disabled={isLoading}
              variant="outline"
              className="rounded-full px-6 h-11 border-primary/40 text-primary hover:bg-primary/10 font-bold text-sm flex items-center gap-2"
            >
              {generatingBDD ? (
                <>
                  <GeminiIcon className="h-4 w-4 animate-spin object-contain" /> Generating BDD...
                </>
              ) : (
                <>
                  <BookOpen className="h-4 w-4" /> Generate BDD Scenarios
                </>
              )}
            </Button>

            {/* Generate Test Cases button */}
            <Button
              onClick={handleGenerate}
              disabled={isLoading}
              className="rounded-full px-8 h-11 shadow-none hover:scale-105 transition-all text-sm font-bold flex items-center gap-2"
            >
              {generating ? (
                <>
                  <GeminiIcon className="h-5 w-5 animate-spin object-contain" /> Generating Tests...
                </>
              ) : (
                <>
                  <Wand2 className="h-5 w-5" /> Generate Test Cases
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Loading Progress Bar */}
        {isLoading && (
          <div className="p-4 text-center space-y-3">
            <div className="relative w-full h-1.5 bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
              <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent animate-laser-h" />
            </div>
            <div className="text-sm font-bold text-primary animate-pulse flex items-center justify-center gap-2">
              <GeminiIcon className="h-4 w-4 object-contain" />
              {generatingBDD
                ? hasGithubRepo
                  ? "Fetching GitHub source code context & generating BDD Gherkin scenarios..."
                  : "Generating BDD Gherkin scenarios..."
                : hasGithubRepo
                ? "Fetching GitHub source code context & synthesizing test cases..."
                : "Analyzing requirements and synthesizing test cases..."}
            </div>
          </div>
        )}
      </div>

      {/* ── Limit Error ── */}
      {limitError && (
        <div className="p-5 rounded-2xl bg-red-500/5 border border-red-500/20 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-red-600 dark:text-red-400">
              Monthly AI generation limit reached ({limitError.plan} plan — {limitError.limit} generation
              {limitError.limit === 1 ? "" : "s"}/mo)
            </p>
            <p className="text-xs text-slate-500 dark:text-white/50 mt-1">
              Upgrade your plan to generate more test cases.
            </p>
          </div>
        </div>
      )}

      {/* ── Results Tabs ── */}
      {(results.length > 0 || bddScenarios.length > 0) && (
        <div className="space-y-6 animate-in fade-in zoom-in-95 duration-500 relative z-10">
          {/* Tab Nav */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-white/5 w-fit">
              <button
                onClick={() => setActiveTab("test-cases")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  activeTab === "test-cases"
                    ? "bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-white/40 hover:text-slate-700 dark:hover:text-white/70"
                }`}
              >
                <Layers className="h-4 w-4" />
                Test Cases {results.length > 0 && `(${results.length})`}
              </button>
              <button
                onClick={() => setActiveTab("bdd-scenarios")}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  activeTab === "bdd-scenarios"
                    ? "bg-white dark:bg-white/10 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-500 dark:text-white/40 hover:text-slate-700 dark:hover:text-white/70"
                }`}
              >
                <BookOpen className="h-4 w-4" />
                BDD Scenarios {bddScenarios.length > 0 && `(${bddScenarios.length})`}
              </button>
            </div>

            {githubContextFetched !== null && (
              <button
                type="button"
                onClick={() => githubFiles.length > 0 && setShowGithubProof((v) => !v)}
                className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                  githubContextFetched
                    ? "bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20 hover:bg-green-500/20 cursor-pointer"
                    : "bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-white/40 cursor-default"
                }`}
              >
                <Github className="h-3.5 w-3.5" />
                {githubContextFetched
                  ? `GitHub code context used${fetchedRepoName ? ` (${fetchedRepoName})` : ""}${githubFiles.length > 0 ? ` · ${githubFiles.length} files` : ""}`
                  : "Requirements only"}
                {githubFiles.length > 0 && (
                  showGithubProof ? <ChevronUp className="h-3.5 w-3.5 ml-0.5" /> : <ChevronDown className="h-3.5 w-3.5 ml-0.5" />
                )}
              </button>
            )}
          </div>

          {/* ── GitHub Source-Code Context Proof Panel ── */}
          {githubContextFetched && githubFiles.length > 0 && showGithubProof && (
            <div className="p-5 rounded-2xl border border-green-500/25 bg-green-500/[0.04] space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-green-700 dark:text-green-400 uppercase tracking-wider">
                  <Github className="h-4 w-4" />
                  Retrieved Source-Code Context ({githubFiles.length} files · {(githubTotalChars / 1024).toFixed(1)} KB sent to Gemini)
                </div>
                {fetchedRepoName && (
                  <span className="text-[11px] font-mono text-slate-500 dark:text-white/50">
                    github.com/{fetchedRepoName}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {githubFiles.map((f) => {
                  const active = (previewFilePath || githubFiles[0]?.path) === f.path;
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => setPreviewFilePath(f.path)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition-colors border ${
                        active
                          ? "bg-primary text-primary-foreground border-primary font-bold"
                          : "bg-white dark:bg-white/5 text-slate-700 dark:text-white/70 border-slate-200 dark:border-white/10 hover:border-primary/40"
                      }`}
                    >
                      {f.path} <span className="opacity-60">({(f.size / 1024).toFixed(1)}KB)</span>
                    </button>
                  );
                })}
              </div>
              {(() => {
                const activeFile = githubFiles.find((f) => f.path === previewFilePath) || githubFiles[0];
                if (!activeFile) return null;
                return (
                  <pre className="text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words text-slate-700 dark:text-white/80 bg-white dark:bg-[#0d0c09] p-3.5 rounded-xl border border-slate-200 dark:border-white/10 max-h-48 overflow-y-auto">
                    {activeFile.preview}
                    {activeFile.size > activeFile.preview.length ? "\n..." : ""}
                  </pre>
                );
              })()}
            </div>
          )}

          {/* ── Test Cases Tab ── */}
          {activeTab === "test-cases" && results.length > 0 && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <CheckCircle2 className="h-6 w-6 text-green-500" /> Review &amp; Refine Test Cases ({results.length})
                </h2>
                <Button
                  onClick={handleSaveAll}
                  variant="outline"
                  className="rounded-full px-5 border-primary/40 text-primary hover:bg-primary/10 font-bold"
                >
                  Save All to Repository ({results.length - savedIds.length} unsaved)
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {results.map((item) => (
                  <EditableTestCard
                    key={item.id}
                    item={item}
                    isSaved={savedIds.includes(item.id)}
                    onUpdate={handleUpdateDraft}
                    onSave={handleSaveToSuite}
                    onDiscard={handleDiscardDraft}
                  />
                ))}
              </div>
            </>
          )}

          {/* ── BDD Scenarios Tab ── */}
          {activeTab === "bdd-scenarios" && bddScenarios.length > 0 && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-3">
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="h-6 w-6 text-primary" />
                  {bddFeature
                    ? `Feature: ${bddFeature}`
                    : `BDD Gherkin Scenarios (${bddScenarios.length})`}
                </h2>
                <Button
                  onClick={handleSaveAllBDD}
                  variant="outline"
                  className="rounded-full px-5 border-primary/40 text-primary hover:bg-primary/10 font-bold"
                >
                  Save All BDD Scenarios ({bddScenarios.length - savedBddIds.length} unsaved)
                </Button>
              </div>

              <div className="space-y-4">
                {bddScenarios.map((scenario, idx) => (
                  <EditableBDDCard
                    key={scenario.id}
                    scenario={scenario}
                    index={idx}
                    isSaved={savedBddIds.includes(scenario.id)}
                    onSaveAsTestCase={handleSaveBDDScenario}
                    onUpdate={updateBddScenario}
                  />
                ))}
              </div>
            </>
          )}

          {/* Empty state for active tab */}
          {activeTab === "test-cases" && results.length === 0 && (
            <div className="text-center py-16 text-slate-400 dark:text-white/30">
              <Layers className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No test cases generated yet. Click "Generate Test Cases".</p>
            </div>
          )}
          {activeTab === "bdd-scenarios" && bddScenarios.length === 0 && (
            <div className="text-center py-16 text-slate-400 dark:text-white/30">
              <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No BDD scenarios generated yet. Click "Generate BDD Scenarios".</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
