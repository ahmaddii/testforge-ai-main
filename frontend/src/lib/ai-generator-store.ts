import { create } from "zustand";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useApp, type TestType } from "@/lib/store";

export type GeneratedCase = {
  id: string;
  project_id: string;
  title: string;
  module: string;
  type: TestType;
  priority: "High" | "Medium" | "Low";
  steps: string[];
  expected: string;
  gherkin?: string;
};

export type BDDScenario = {
  id: string;
  title: string;
  gherkin: string;
};

export type GitHubContextFile = {
  path: string;
  size: number;
  preview: string;
};

export type ActiveTab = "test-cases" | "bdd-scenarios";

interface AIGeneratorState {
  selectedProjectId: string;
  selectedReq: string;
  customPrompt: string;
  generating: boolean;
  generatingBDD: boolean;
  results: GeneratedCase[];
  bddScenarios: BDDScenario[];
  bddFeature: string;
  savedIds: string[];
  savedBddIds: string[];
  activeTab: ActiveTab;
  limitError: { plan?: string; limit?: number } | null;
  githubContextFetched: boolean | null;
  fetchedRepoName: string | null;
  githubFiles: GitHubContextFile[];
  githubTotalChars: number;

  setSelectedProjectId: (id: string) => void;
  setSelectedReq: (reqId: string) => void;
  setCustomPrompt: (prompt: string) => void;
  setActiveTab: (tab: ActiveTab) => void;
  setGithubContextFetched: (fetched: boolean | null) => void;

  updateResult: (updated: GeneratedCase) => void;
  discardResult: (id: string) => void;
  markSavedId: (id: string) => void;

  updateBddScenario: (updated: BDDScenario) => void;
  markSavedBddId: (id: string) => void;

  generateTestCases: () => Promise<void>;
  generateBDDScenarios: () => Promise<void>;
}

export const useAIGeneratorStore = create<AIGeneratorState>((set, get) => ({
  selectedProjectId: "",
  selectedReq: "",
  customPrompt: "",
  generating: false,
  generatingBDD: false,
  results: [],
  bddScenarios: [],
  bddFeature: "",
  savedIds: [],
  savedBddIds: [],
  activeTab: "test-cases",
  limitError: null,
  githubContextFetched: null,
  fetchedRepoName: null,
  githubFiles: [],
  githubTotalChars: 0,

  setSelectedProjectId: (id) => set({ selectedProjectId: id }),
  setSelectedReq: (reqId) => set({ selectedReq: reqId }),
  setCustomPrompt: (prompt) => set({ customPrompt: prompt }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setGithubContextFetched: (fetched) => set({ githubContextFetched: fetched }),

  updateResult: (updated) =>
    set((state) => ({
      results: state.results.map((r) => (r.id === updated.id ? updated : r)),
    })),

  discardResult: (id) =>
    set((state) => ({
      results: state.results.filter((r) => r.id !== id),
    })),

  markSavedId: (id) =>
    set((state) => ({
      savedIds: state.savedIds.includes(id) ? state.savedIds : [...state.savedIds, id],
    })),

  updateBddScenario: (updated) =>
    set((state) => ({
      bddScenarios: state.bddScenarios.map((s) => (s.id === updated.id ? updated : s)),
    })),

  markSavedBddId: (id) =>
    set((state) => ({
      savedBddIds: state.savedBddIds.includes(id) ? state.savedBddIds : [...state.savedBddIds, id],
    })),

  generateTestCases: async () => {
    const { selectedProjectId, selectedReq, customPrompt, generating } = get();
    if (generating) return;

    const { projects, requirements, fetchData } = useApp.getState();

    if (!selectedReq && !customPrompt.trim()) {
      toast.error("Please select a requirement or enter a custom prompt");
      return;
    }

    const targetReq = requirements.find((r) => r.id === selectedReq);
    const targetProjectId = targetReq?.project_id || selectedProjectId || projects[0]?.id;
    if (!targetProjectId) {
      toast.error("No active project found. Please create a project first.");
      return;
    }

    set({
      generating: true,
      results: [],
      savedIds: [],
      limitError: null,
      githubContextFetched: null,
      githubFiles: [],
      githubTotalChars: 0,
    });

    try {
      let targetReqId = selectedReq === "ALL" ? undefined : selectedReq;

      if (!targetReqId && customPrompt.trim()) {
        const newReq = await api.post("/requirements", {
          project_id: targetProjectId,
          title: customPrompt.trim().length > 50 ? customPrompt.trim().substring(0, 50) + "..." : customPrompt.trim(),
          description: customPrompt.trim(),
          priority: "High",
          status: "Approved",
        });
        targetReqId = newReq.id;
        await fetchData();
      }

      const data = await api.post("/generate", {
        project_id: targetProjectId,
        requirement_id: targetReqId || undefined,
        preview: true,
      });

      const generatedCases: GeneratedCase[] = (data.cases || []).map((tc: any, idx: number) => ({
        id: tc.temp_id || tc.id || `gen-${Date.now()}-${idx}`,
        project_id: targetProjectId,
        title: tc.title || "Untitled Test Scenario",
        module: tc.module || targetReq?.title || "AI Discovered",
        type: (tc.type === "negative" || tc.type === "edge" ? tc.type : "positive") as TestType,
        priority: (tc.priority === "Low" || tc.priority === "Medium" ? tc.priority : "High") as "High" | "Medium" | "Low",
        steps: Array.isArray(tc.steps)
          ? tc.steps
          : typeof tc.steps === "string"
          ? tc.steps.split("\n").filter(Boolean)
          : ["Execute verification steps"],
        expected: tc.expected || "Assert successful outcome",
        gherkin: tc.gherkin || undefined,
      }));

      set({
        results: generatedCases,
        githubContextFetched: data.github_context_fetched ?? null,
        fetchedRepoName: data.repo_name ?? null,
        githubFiles: Array.isArray(data.github_files) ? data.github_files : [],
        githubTotalChars: typeof data.github_total_chars === "number" ? data.github_total_chars : 0,
        activeTab: "test-cases",
      });
      toast.success(
        `Synthesized ${generatedCases.length} test cases! Review, refine, and save to your repository.`
      );
    } catch (err: any) {
      console.error("AI Generation Error:", err);
      if (
        err?.code === "billing_limit_exceeded" ||
        err?.error?.includes("monthly AI generation limit")
      ) {
        set({ limitError: err?.details || { plan: "free", limit: 1 } });
      } else {
        toast.error(err?.error || err?.message || "Failed to generate test cases via AI.");
      }
    } finally {
      set({ generating: false });
    }
  },

  generateBDDScenarios: async () => {
    const { selectedProjectId, selectedReq, customPrompt, generatingBDD } = get();
    if (generatingBDD) return;

    const { projects, requirements, fetchData } = useApp.getState();

    if (!selectedReq && !customPrompt.trim()) {
      toast.error("Please select a requirement or enter a custom prompt");
      return;
    }

    const targetReq = requirements.find((r) => r.id === selectedReq);
    const targetProjectId = targetReq?.project_id || selectedProjectId || projects[0]?.id;
    if (!targetProjectId) {
      toast.error("No active project found. Please create a project first.");
      return;
    }

    set({
      generatingBDD: true,
      bddScenarios: [],
      savedBddIds: [],
      bddFeature: "",
      githubContextFetched: null,
      githubFiles: [],
      githubTotalChars: 0,
    });

    try {
      let targetReqId = selectedReq === "ALL" ? undefined : selectedReq;

      if (!targetReqId && customPrompt.trim()) {
        const newReq = await api.post("/requirements", {
          project_id: targetProjectId,
          title: customPrompt.trim().length > 50 ? customPrompt.trim().substring(0, 50) + "..." : customPrompt.trim(),
          description: customPrompt.trim(),
          priority: "High",
          status: "Approved",
        });
        targetReqId = newReq.id;
        await fetchData();
      }

      const data = await api.post("/generate/bdd", {
        project_id: targetProjectId,
        requirement_id: targetReqId || undefined,
      });

      const scenarios: BDDScenario[] = (data.scenarios || []).map((s: any, idx: number) => ({
        id: `bdd-${Date.now()}-${idx}`,
        title: s.title || `Scenario ${idx + 1}`,
        gherkin: s.gherkin || "",
      }));

      set({
        bddFeature: data.feature || "",
        bddScenarios: scenarios,
        githubContextFetched: data.github_context_fetched ?? null,
        fetchedRepoName: data.repo_name ?? null,
        githubFiles: Array.isArray(data.github_files) ? data.github_files : [],
        githubTotalChars: typeof data.github_total_chars === "number" ? data.github_total_chars : 0,
        activeTab: "bdd-scenarios",
      });
      toast.success(`Generated ${scenarios.length} BDD Gherkin scenarios!`);
    } catch (err: any) {
      console.error("BDD Generation Error:", err);
      toast.error(err?.error || err?.message || "Failed to generate BDD scenarios.");
    } finally {
      set({ generatingBDD: false });
    }
  },
}));

