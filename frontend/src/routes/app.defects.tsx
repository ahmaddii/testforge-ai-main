import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Bug, Search, Plus, Trash2, ExternalLink, ShieldAlert, CheckCircle2, Clock,
  Save, UserCheck, Camera, Upload, X, Maximize2, ChevronDown, ArrowUpDown
} from "lucide-react";
import { useApp, type Defect } from "@/lib/store";
import { PageSkeleton } from "@/components/page-skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { toast } from "sonner";

export const Route = createFileRoute("/app/defects")({
  component: DefectsPage,
  head: () => ({ meta: [{ title: "Defect & Bug Tracker — Speclane" }] }),
});

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function DefectsPage() {
  const { defects, projects, requirements, testCases, teamMembers, user, fetchData, loading } = useApp();
  const [projectId, setProjectId] = useState("all");
  const [q, setQ] = useState("");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "severity" | "status">("newest");

  // Modals & Drawers
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [viewingDefect, setViewingDefect] = useState<Defect | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  // Create form state
  const [newDefect, setNewDefect] = useState({
    project_id: "",
    requirement_id: "none",
    test_case_id: "none",
    title: "",
    description: "",
    severity: "Major" as Defect["severity"],
    assignee: "",
    evidence_urls: [] as string[],
  });
  const [newEvidenceUrlInput, setNewEvidenceUrlInput] = useState("");
  const [detailEvidenceUrlInput, setDetailEvidenceUrlInput] = useState("");
  const [resolutionDraft, setResolutionDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [savingDetail, setSavingDetail] = useState(false);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (projects.length > 0 && !newDefect.project_id) {
      setNewDefect((prev) => ({ ...prev, project_id: projects[0].id }));
    }
  }, [projects, newDefect.project_id]);

  // Assignee choices from team members + current user
  const assigneeOptions = useMemo(() => {
    const set = new Set<string>();
    if (user?.name) set.add(user.name);
    else if (user?.email) set.add(user.email.split("@")[0]);
    for (const m of teamMembers || []) {
      const label = m.name || m.full_name || m.email?.split("@")[0];
      if (label) set.add(label);
    }
    for (const d of defects) {
      if (d.assignee) set.add(d.assignee);
    }
    return Array.from(set);
  }, [user, teamMembers, defects]);

  const filteredDefects = useMemo(() => {
    const sevRank: Record<string, number> = { Critical: 0, Major: 1, Minor: 2 };
    const statusRank: Record<string, number> = { Open: 0, "In Progress": 1, Fixed: 2, Closed: 3 };

    const list = defects.filter((d) => {
      if (projectId !== "all" && d.project_id !== projectId) return false;
      if (severityFilter !== "all" && d.severity !== severityFilter) return false;
      if (statusFilter !== "all" && d.status !== statusFilter) return false;
      if (assigneeFilter === "unassigned" && d.assignee) return false;
      if (assigneeFilter !== "all" && assigneeFilter !== "unassigned" && d.assignee !== assigneeFilter) return false;
      if (q && !`${d.title} ${d.description} ${d.assignee || ""} ${d.resolution_notes || ""}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "severity") return (sevRank[a.severity] ?? 9) - (sevRank[b.severity] ?? 9);
      if (sortBy === "status") return (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      return (b.created_at || "").localeCompare(a.created_at || "");
    });
  }, [defects, projectId, severityFilter, statusFilter, assigneeFilter, q, sortBy]);

  const openDetail = (d: Defect) => {
    setViewingDefect(d);
    setResolutionDraft(d.resolution_notes || "");
    setDetailEvidenceUrlInput("");
  };

  const handleCreateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const urls: string[] = [];
    for (const f of Array.from(files)) {
      if (f.size > 4 * 1024 * 1024) {
        toast.error(`${f.name} is larger than 4MB`);
        continue;
      }
      const dataUrl = await readFileAsDataUrl(f);
      urls.push(dataUrl);
    }
    setNewDefect((prev) => ({ ...prev, evidence_urls: [...prev.evidence_urls, ...urls] }));
    e.target.value = "";
  };

  const handleDetailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!viewingDefect) return;
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const urls: string[] = [];
    for (const f of Array.from(files)) {
      if (f.size > 4 * 1024 * 1024) {
        toast.error(`${f.name} is larger than 4MB`);
        continue;
      }
      urls.push(await readFileAsDataUrl(f));
    }
    const nextEvidence = [...(viewingDefect.evidence_urls || []), ...urls];
    await patchDefect(viewingDefect.id, { evidence_urls: nextEvidence }, "Screenshot evidence attached");
    e.target.value = "";
  };

  const handleCreate = async () => {
    if (!newDefect.title.trim() || !newDefect.project_id) {
      return toast.error("Please fill in Defect Title and Project");
    }
    setSubmitting(true);
    try {
      const payload: any = {
        project_id: newDefect.project_id,
        title: newDefect.title.trim(),
        description: newDefect.description,
        severity: newDefect.severity,
        assignee: newDefect.assignee && newDefect.assignee !== "unassigned" ? newDefect.assignee : null,
        evidence_urls: newDefect.evidence_urls,
      };
      if (newDefect.requirement_id !== "none") payload.requirement_id = newDefect.requirement_id;
      if (newDefect.test_case_id !== "none") payload.test_case_id = newDefect.test_case_id;

      await api.post("/defects", payload);
      toast.success("Defect logged successfully");
      setIsCreateOpen(false);
      setNewDefect({
        project_id: projects[0]?.id || "",
        requirement_id: "none",
        test_case_id: "none",
        title: "",
        description: "",
        severity: "Major",
        assignee: "",
        evidence_urls: [],
      });
      setNewEvidenceUrlInput("");
      await fetchData();
    } catch {
      toast.error("Failed to log defect");
    } finally {
      setSubmitting(false);
    }
  };

  const patchDefect = async (id: string, updates: Partial<Defect>, successMsg?: string) => {
    setSavingDetail(true);
    try {
      const updated = await api.patch(`/defects/${id}`, updates);
      if (successMsg) toast.success(successMsg);
      await fetchData();
      if (viewingDefect && viewingDefect.id === id) {
        setViewingDefect((prev) => (prev ? { ...prev, ...updates, ...(updated || {}) } : null));
      }
    } catch {
      toast.error("Failed to update defect");
    } finally {
      setSavingDetail(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Delete defect "${title}"?`)) return;
    try {
      await api.delete(`/defects/${id}`);
      toast.success("Defect deleted");
      if (viewingDefect?.id === id) setViewingDefect(null);
      await fetchData();
    } catch {
      toast.error("Failed to delete defect");
    }
  };

  const getSeverityBadge = (sev: string) => {
    switch (sev) {
      case "Critical":
        return <Badge className="bg-red-500/15 text-red-500 border-red-500/30">CRITICAL</Badge>;
      case "Major":
        return <Badge className="bg-orange-500/15 text-orange-500 border-orange-500/30">MAJOR</Badge>;
      case "Minor":
        return <Badge className="bg-primary/15 text-primary border-primary/30">MINOR</Badge>;
      default:
        return <Badge variant="outline">{sev}</Badge>;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Open":
        return <ShieldAlert className="h-4 w-4 text-red-500" />;
      case "Fixed":
      case "Closed":
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case "In Progress":
        return <Clock className="h-4 w-4 text-yellow-500" />;
      default:
        return <div className="h-4 w-4 rounded-full border border-muted-foreground" />;
    }
  };

  if (loading) {
    return <PageSkeleton cards={4} rows={8} />;
  }

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-6 max-w-7xl relative">
      {/* Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
        <div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight bg-gradient-to-br from-slate-900 to-slate-800 dark:from-white dark:to-white/60 bg-clip-text text-transparent mb-1 flex items-center gap-3">
            <Bug className="h-8 w-8 text-primary" /> Defect &amp; Bug Tracker
          </h1>
          <p className="text-muted-foreground text-sm">
            Log bugs with screenshot evidence, manage severity &amp; status, assign owners, and track resolution.
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="w-48 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-slate-900 dark:text-white">
              <SelectValue placeholder="All Projects" />
            </SelectTrigger>
            <SelectContent className="bg-white dark:bg-[#14120B] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white">
              <SelectItem value="all">All Projects</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gradient-bg text-primary-foreground font-bold rounded-full px-6 shadow-none">
                <Plus className="mr-2 h-4 w-4" /> Create Defect
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-[#14120B] border-white/10 text-white sm:max-w-[560px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-2xl font-bold flex items-center gap-2">
                  <Bug className="text-primary h-6 w-6" /> Log New Defect
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Project</Label>
                    <Select value={newDefect.project_id} onValueChange={(v) => setNewDefect({ ...newDefect, project_id: v })}>
                      <SelectTrigger className="bg-white/5 border-white/10">
                        <SelectValue placeholder="Select Project" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#14120B] border-white/10 text-white">
                        {projects.map((p) => (
                          <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Severity</Label>
                    <Select value={newDefect.severity} onValueChange={(v: any) => setNewDefect({ ...newDefect, severity: v })}>
                      <SelectTrigger className="bg-white/5 border-white/10"><SelectValue /></SelectTrigger>
                      <SelectContent className="bg-[#14120B] border-white/10 text-white">
                        <SelectItem value="Critical">Critical</SelectItem>
                        <SelectItem value="Major">Major</SelectItem>
                        <SelectItem value="Minor">Minor</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Defect Title</Label>
                  <Input
                    placeholder="e.g. Waitlist submit button fails on invalid email"
                    className="bg-white/5 border-white/10"
                    value={newDefect.title}
                    onChange={(e) => setNewDefect({ ...newDefect, title: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Assign To</Label>
                    <Select value={newDefect.assignee || "unassigned"} onValueChange={(v) => setNewDefect({ ...newDefect, assignee: v === "unassigned" ? "" : v })}>
                      <SelectTrigger className="bg-white/5 border-white/10 text-white">
                        <SelectValue placeholder="Unassigned" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#14120B] border-white/10 text-white">
                        <SelectItem value="unassigned">Unassigned</SelectItem>
                        {assigneeOptions.map((a) => (
                          <SelectItem key={a} value={a}>{a}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Failed Test Case (Optional)</Label>
                    <Select value={newDefect.test_case_id} onValueChange={(v) => setNewDefect({ ...newDefect, test_case_id: v })}>
                      <SelectTrigger className="bg-white/5 border-white/10 text-white">
                        <SelectValue placeholder="None" />
                      </SelectTrigger>
                      <SelectContent className="bg-[#14120B] border-white/10 text-white max-h-60">
                        <SelectItem value="none">None</SelectItem>
                        {testCases.filter((t) => t.project_id === newDefect.project_id).map((t) => (
                          <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Related Requirement (Optional)</Label>
                  <Select value={newDefect.requirement_id} onValueChange={(v) => setNewDefect({ ...newDefect, requirement_id: v })}>
                    <SelectTrigger className="bg-white/5 border-white/10 text-white">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white max-h-60">
                      <SelectItem value="none">None</SelectItem>
                      {requirements.filter((r) => r.project_id === newDefect.project_id).map((r) => (
                        <SelectItem key={r.id} value={r.id}>{r.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Description &amp; Reproduction Steps</Label>
                  <Textarea
                    placeholder="Describe steps to reproduce, actual vs expected behavior..."
                    className="bg-white/5 border-white/10 min-h-[100px]"
                    value={newDefect.description}
                    onChange={(e) => setNewDefect({ ...newDefect, description: e.target.value })}
                  />
                </div>

                {/* Screenshot / Evidence Attachment */}
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-primary" /> Screenshot &amp; Evidence Attachments
                  </Label>
                  <div className="flex gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-xs font-semibold">
                      <Upload className="h-3.5 w-3.5" /> Upload Screenshot
                      <input type="file" accept="image/*" multiple className="hidden" onChange={handleCreateUpload} />
                    </label>
                    <Input
                      placeholder="Or paste screenshot URL..."
                      value={newEvidenceUrlInput}
                      onChange={(e) => setNewEvidenceUrlInput(e.target.value)}
                      className="bg-white/5 border-white/10 text-xs h-9 flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (!newEvidenceUrlInput.trim()) return;
                        setNewDefect((prev) => ({
                          ...prev,
                          evidence_urls: [...prev.evidence_urls, newEvidenceUrlInput.trim()],
                        }));
                        setNewEvidenceUrlInput("");
                      }}
                      className="border-white/10 text-xs h-9"
                    >
                      Add
                    </Button>
                  </div>
                  {newDefect.evidence_urls.length > 0 && (
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {newDefect.evidence_urls.map((url, idx) => (
                        <div key={idx} className="relative group rounded-xl overflow-hidden border border-white/10 h-20 bg-black/40">
                          <img src={url} alt={`Evidence ${idx + 1}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() =>
                              setNewDefect((prev) => ({
                                ...prev,
                                evidence_urls: prev.evidence_urls.filter((_, i) => i !== idx),
                              }))
                            }
                            className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-0.5 hover:bg-red-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setIsCreateOpen(false)} className="text-white/50 hover:text-white">
                  Cancel
                </Button>
                <Button onClick={handleCreate} disabled={submitting} className="gradient-bg text-primary-foreground font-bold shadow-none rounded-full px-6">
                  {submitting ? "Logging..." : "Log Defect"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4 relative z-10">
        <Card className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10">
          <CardHeader className="pb-2"><CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Total Defects</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-slate-900 dark:text-white">{filteredDefects.length}</div></CardContent>
        </Card>
        <Card className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 border-l-red-500/50">
          <CardHeader className="pb-2"><CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Open</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-red-500">{filteredDefects.filter((d) => d.status === "Open").length}</div></CardContent>
        </Card>
        <Card className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 border-l-primary/50">
          <CardHeader className="pb-2"><CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-widest">In Progress</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-primary">{filteredDefects.filter((d) => d.status === "In Progress").length}</div></CardContent>
        </Card>
        <Card className="bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/10 border-l-green-500/50">
          <CardHeader className="pb-2"><CardTitle className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Resolved (Fixed/Closed)</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-green-500">{filteredDefects.filter((d) => d.status === "Fixed" || d.status === "Closed").length}</div></CardContent>
        </Card>
      </div>

      {/* Filters & Table */}
      <div className="rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#14120B] p-6 shadow-none relative z-10">
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search title, description, assignee, or resolution..."
              className="pl-10 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-slate-900 dark:text-white"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <Select value={severityFilter} onValueChange={setSeverityFilter}>
            <SelectTrigger className="w-36 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-xs">
              <SelectValue placeholder="Severity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Severities</SelectItem>
              <SelectItem value="Critical">Critical</SelectItem>
              <SelectItem value="Major">Major</SelectItem>
              <SelectItem value="Minor">Minor</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-36 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="Open">Open</SelectItem>
              <SelectItem value="In Progress">In Progress</SelectItem>
              <SelectItem value="Fixed">Fixed</SelectItem>
              <SelectItem value="Closed">Closed</SelectItem>
            </SelectContent>
          </Select>

          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger className="w-36 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-xs">
              <UserCheck className="h-3.5 w-3.5 mr-1 text-primary" />
              <SelectValue placeholder="Assignee" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Assignees</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {assigneeOptions.map((a) => (
                <SelectItem key={a} value={a}>{a}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
            <SelectTrigger className="w-36 bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 rounded-full text-xs">
              <ArrowUpDown className="h-3.5 w-3.5 mr-1 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="severity">By Severity</SelectItem>
              <SelectItem value="status">By Status</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-white/10 hover:bg-transparent">
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Defect</TableHead>
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Status</TableHead>
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Severity</TableHead>
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Assignee</TableHead>
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Evidence</TableHead>
                <TableHead className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Reported</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredDefects.map((d) => (
                <TableRow key={d.id} className="border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/[0.02] group transition-colors cursor-pointer" onClick={() => openDetail(d)}>
                  <TableCell className="py-4">
                    <div className="font-bold text-slate-900 dark:text-white text-sm mb-0.5">{d.title}</div>
                    <div className="text-xs text-muted-foreground line-clamp-1">{d.description}</div>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-white/80 hover:text-primary">
                          {getStatusIcon(d.status)} {d.status} <ChevronDown className="h-3 w-3 opacity-50" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {(["Open", "In Progress", "Fixed", "Closed"] as Defect["status"][]).map((st) => (
                          <DropdownMenuItem key={st} onClick={() => patchDefect(d.id, { status: st }, `Status updated to ${st}`)}>
                            {st}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button className="flex items-center gap-1">
                          {getSeverityBadge(d.severity)}
                          <ChevronDown className="h-3 w-3 opacity-40" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {(["Critical", "Major", "Minor"] as Defect["severity"][]).map((sev) => (
                          <DropdownMenuItem key={sev} onClick={() => patchDefect(d.id, { severity: sev }, `Severity updated to ${sev}`)}>
                            {getSeverityBadge(sev)}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                  <TableCell>
                    {d.assignee ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-white/80">
                        <UserCheck className="h-3.5 w-3.5 text-primary" /> {d.assignee}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Unassigned</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {(d.evidence_urls?.length || 0) > 0 ? (
                      <Badge variant="outline" className="text-[10px] gap-1 border-primary/30 text-primary">
                        <Camera className="h-3 w-3" /> {d.evidence_urls!.length}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {new Date(d.created_at).toLocaleDateString()}
                  </TableCell>
                  <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => openDetail(d)} className="h-8 w-8 text-slate-400 hover:text-primary">
                        <ExternalLink className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(d.id, d.title)} className="h-8 w-8 text-slate-400 hover:text-red-500">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filteredDefects.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="h-40 text-center text-muted-foreground italic">
                    No defects found matching your criteria.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Lightbox for Fullscreen Screenshot Preview */}
      <Dialog open={!!lightboxImg} onOpenChange={(o) => !o && setLightboxImg(null)}>
        <DialogContent className="sm:max-w-4xl bg-black/95 border-white/10 p-2">
          {lightboxImg && <img src={lightboxImg} alt="Defect Evidence" className="w-full max-h-[80vh] object-contain rounded-xl" />}
        </DialogContent>
      </Dialog>

      {/* View & Manage Defect Details Sheet */}
      <Sheet open={!!viewingDefect} onOpenChange={(o) => !o && setViewingDefect(null)}>
        <SheetContent className="bg-[#14120B] border-white/10 text-white sm:max-w-[540px] overflow-y-auto">
          <SheetHeader className="mb-6">
            <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-widest mb-1">
              <Bug className="h-4 w-4" /> Defect Details &amp; Resolution
            </div>
            <SheetTitle className="text-2xl font-black text-white">{viewingDefect?.title}</SheetTitle>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {viewingDefect && getSeverityBadge(viewingDefect.severity)}
              <Badge variant="outline" className="border-white/10 bg-white/5 text-white/70">{viewingDefect?.status}</Badge>
              {viewingDefect?.resolved_at && (
                <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[10px]">
                  Resolved {new Date(viewingDefect.resolved_at).toLocaleString()}
                </Badge>
              )}
            </div>
          </SheetHeader>

          {viewingDefect && (
            <div className="space-y-6 pb-8">
              {/* Status, Severity & Assignment */}
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-white/40">Status</Label>
                  <Select
                    value={viewingDefect.status}
                    onValueChange={(v) => patchDefect(viewingDefect.id, { status: v as Defect["status"] }, `Marked as ${v}`)}
                    disabled={savingDetail}
                  >
                    <SelectTrigger className="bg-white/5 border-white/10 text-white h-10 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="Open">Open</SelectItem>
                      <SelectItem value="In Progress">In Progress</SelectItem>
                      <SelectItem value="Fixed">Fixed</SelectItem>
                      <SelectItem value="Closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-white/40">Severity</Label>
                  <Select
                    value={viewingDefect.severity}
                    onValueChange={(v) => patchDefect(viewingDefect.id, { severity: v as Defect["severity"] }, `Severity set to ${v}`)}
                    disabled={savingDetail}
                  >
                    <SelectTrigger className="bg-white/5 border-white/10 text-white h-10 rounded-xl text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="Critical">Critical</SelectItem>
                      <SelectItem value="Major">Major</SelectItem>
                      <SelectItem value="Minor">Minor</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[10px] font-bold uppercase text-white/40">Assignee</Label>
                  <Select
                    value={viewingDefect.assignee || "unassigned"}
                    onValueChange={(v) =>
                      patchDefect(viewingDefect.id, { assignee: v === "unassigned" ? null : v }, v === "unassigned" ? "Unassigned" : `Assigned to ${v}`)
                    }
                    disabled={savingDetail}
                  >
                    <SelectTrigger className="bg-white/5 border-white/10 text-white h-10 rounded-xl text-xs">
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                    <SelectContent className="bg-[#14120B] border-white/10 text-white">
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {assigneeOptions.map((a) => (
                        <SelectItem key={a} value={a}>{a}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <h4 className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Description &amp; Reproduction</h4>
                <div className="p-4 rounded-2xl bg-white/5 border border-white/10 text-sm leading-relaxed text-white/80 whitespace-pre-wrap">
                  {viewingDefect.description || "No description provided."}
                </div>
              </div>

              {/* Screenshot Evidence Gallery */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-bold text-white/40 uppercase tracking-widest flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-primary" /> Screenshot &amp; Evidence ({viewingDefect.evidence_urls?.length || 0})
                  </h4>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 text-primary hover:bg-primary/25 text-[11px] font-bold">
                    <Upload className="h-3 w-3" /> Upload Image
                    <input type="file" accept="image/*" multiple className="hidden" onChange={handleDetailUpload} />
                  </label>
                </div>

                <div className="flex gap-2">
                  <Input
                    placeholder="Paste screenshot URL..."
                    value={detailEvidenceUrlInput}
                    onChange={(e) => setDetailEvidenceUrlInput(e.target.value)}
                    className="bg-white/5 border-white/10 text-xs h-9"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-white/10 h-9 text-xs"
                    onClick={async () => {
                      if (!detailEvidenceUrlInput.trim()) return;
                      const next = [...(viewingDefect.evidence_urls || []), detailEvidenceUrlInput.trim()];
                      await patchDefect(viewingDefect.id, { evidence_urls: next }, "Evidence URL added");
                      setDetailEvidenceUrlInput("");
                    }}
                  >
                    Attach
                  </Button>
                </div>

                {(viewingDefect.evidence_urls?.length || 0) > 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {viewingDefect.evidence_urls!.map((url, idx) => (
                      <div key={idx} className="relative group rounded-2xl overflow-hidden border border-white/10 h-28 bg-black/40">
                        <img
                          src={url}
                          alt={`Evidence ${idx + 1}`}
                          className="w-full h-full object-cover cursor-pointer"
                          onClick={() => setLightboxImg(url)}
                        />
                        <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => setLightboxImg(url)}
                            className="bg-black/75 text-white rounded-full p-1 hover:bg-primary"
                            title="View Fullscreen"
                          >
                            <Maximize2 className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => {
                              const next = viewingDefect.evidence_urls!.filter((_, i) => i !== idx);
                              patchDefect(viewingDefect.id, { evidence_urls: next }, "Evidence removed");
                            }}
                            className="bg-black/75 text-white rounded-full p-1 hover:bg-red-500"
                            title="Remove"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-white/30 italic">No screenshot evidence attached yet.</p>
                )}
              </div>

              {/* Resolution Notes */}
              <div className="space-y-2">
                <h4 className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Resolution Notes</h4>
                <Textarea
                  rows={3}
                  value={resolutionDraft}
                  onChange={(e) => setResolutionDraft(e.target.value)}
                  placeholder="Document root cause, fix PR/commit, and verification notes..."
                  className="bg-white/5 border-white/10 text-white text-xs rounded-xl"
                />
                <Button
                  size="sm"
                  disabled={savingDetail}
                  onClick={() => patchDefect(viewingDefect.id, { resolution_notes: resolutionDraft }, "Resolution notes saved")}
                  className="rounded-full text-xs font-bold"
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" /> Save Resolution Notes
                </Button>
              </div>

              {/* Metadata */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Project</div>
                  <div className="text-xs font-bold truncate">{projects.find((p) => p.id === viewingDefect.project_id)?.name || "Unknown"}</div>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10">
                  <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Date Reported</div>
                  <div className="text-xs font-bold">{new Date(viewingDefect.created_at).toLocaleString()}</div>
                </div>
                {viewingDefect.requirement_id && (
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 col-span-2">
                    <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Related Requirement</div>
                    <div className="text-xs font-bold text-primary truncate">
                      {requirements.find((r) => r.id === viewingDefect.requirement_id)?.title || "Linked Requirement"}
                    </div>
                  </div>
                )}
                {viewingDefect.test_case_id && (
                  <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 col-span-2">
                    <div className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-1">Failed Test Case</div>
                    <div className="text-xs font-bold text-red-400 truncate">
                      {testCases.find((t) => t.id === viewingDefect.test_case_id)?.title || "Linked Test Case"}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <Button variant="outline" className="flex-1 border-white/10 text-white hover:bg-white/5 rounded-xl h-11" onClick={() => setViewingDefect(null)}>
                  Close
                </Button>
                <Button variant="destructive" className="rounded-xl h-11 px-5" onClick={() => handleDelete(viewingDefect.id, viewingDefect.title)}>
                  <Trash2 className="h-4 w-4 mr-1.5" /> Delete
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
