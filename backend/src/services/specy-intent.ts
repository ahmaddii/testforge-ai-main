/**
 * Specy Intent Classifier & Autonomous Action Router
 *
 * Accurately classifies user requests into discrete QA agent capabilities with
 * negation awareness, live URL detection, and parameter extraction.
 */

export type SpecyIntent =
  | 'live_url_inspection'
  | 'defect_creation'
  | 'test_plan_creation'
  | 'ai_review'
  | 'bdd_generation'
  | 'test_execution'
  | 'audit_inspection'
  | 'execution_history'
  | 'defect_investigation'
  | 'repository_analysis'
  | 'test_generation'
  | 'requirement_creation'
  | 'workspace_query';

export interface ClassifiedIntent {
  intent: SpecyIntent;
  confidence: number;
  reasoning: string;
  filterKeyword?: string;
  explicitUrl?: string;
  requirementTitle?: string;
  requirementDescription?: string;
  defectTitle?: string;
  defectSeverity?: 'Critical' | 'High' | 'Medium' | 'Low';
  planName?: string;
  planSprint?: string;
  targetRunId?: string;
  runAll?: boolean;
}

/**
 * Extract an explicit HTTP/HTTPS URL from user prompt
 */
export function extractUrlFromText(text: string): string | null {
  if (!text) return null;
  const match = text.match(/https?:\/\/[^\s\)\],;'"]+/i);
  if (!match) return null;
  return match[0].replace(/[\.\,\;\:\?\!]+$/, '');
}

/**
 * Check if the text contains explicit negation regarding test execution
 */
export function hasExecutionNegation(lower: string): boolean {
  return (
    /\b(do not|don'?t|never|without|stop|no|avoid|refrain from)\s+(run|execute|trigger|start|launch|running|executing)\b/i.test(lower) ||
    /\b(without\s+executing|without\s+running|not\s+to\s+execute|not\s+to\s+run)\b/i.test(lower) ||
    /\b(inspect\s+only|audit\s+only|dry\s+run|simulation\s+only|read\s*only)\b/i.test(lower) ||
    /\b(do\s+not\s+execute\s+tests|do\s+not\s+run\s+tests|don'?t\s+run\s+any\s+tests|do\s+not\s+run\s+any\s+tests)\b/i.test(lower)
  );
}

/**
 * Classify user prompt into a structured autonomous agent intent
 */
export function classifySpecyIntent(message: string): ClassifiedIntent {
  const clean = message.trim();
  const lower = clean.toLowerCase();
  const explicitUrl = extractUrlFromText(clean) || undefined;

  const uuidMatch = clean.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
  const targetRunId = uuidMatch ? uuidMatch[0] : undefined;

  const isNegated = hasExecutionNegation(lower);

  // Guard so pure conceptual/general SQA questions stay conversational instead of triggering project tools
  const isGeneralQaQuestion =
    /^(how\s+(?:do|can|should|to|would)|what\s+(?:is|are|causes?|does)|why\s+(?:do|does|are)\s+(?:flaky|automated|e2e|unit|integration|ci)|explain|define|compare|best\s+practices?\s+for|difference\s+between|tips\s+for)\b/i.test(lower) &&
    !/\b(my|our|this\s+project|current\s+project|workspace|latest|last\s+run|recent\s+run|saved\s+evidence)\b/i.test(lower);

  // 1. Live URL / Browser QA Inspection
  // When user supplies an explicit URL and asks to inspect/check/audit/browse/visit/scan/analyze it
  // (and isn't asking to run saved test cases against it).
  const isAskingForSavedRunEvidence = /\b(saved\s+evidence|execution\s+records|last\s+run|execution\s+run)\b/i.test(lower);
  const isAskingToRunSavedSuite = /\b(run|execute|trigger|start|launch)\s+(all\s+|pending\s+|the\s+|my\s+)?(test\s+cases|tests|suite|smoke\s+tests)\b/i.test(lower);
  if (
    explicitUrl &&
    !isAskingForSavedRunEvidence &&
    !isAskingToRunSavedSuite &&
    /\b(inspect|browse|visit|open|check|audit|scan|analyze|explore|screenshot|look\s+at|review|route|page|site|url|endpoint|console|ui)\b/i.test(lower)
  ) {
    return {
      intent: 'live_url_inspection',
      confidence: 0.97,
      reasoning: 'User requested live Playwright browser inspection & Gemini Vision QA audit on an explicit URL.',
      explicitUrl,
      targetRunId,
    };
  }

  // 2. Audit / Saved Execution Evidence Inspection (Strictly Read-Only)
  const isAuditRequest =
    /\b(audit|inspect\s+evidence|inspect\s+the\s+saved\s+evidence|saved\s+evidence|evidence\s+only|review\s+evidence|verify\s+records)\b/i.test(lower) ||
    (isNegated && /\b(inspect|audit|check|verify|evidence|records|results)\b/i.test(lower));

  if (isAuditRequest && !/\b(test\s+cases?|test\s+suite|suite|duplicates?|quality)\b/i.test(lower)) {
    return {
      intent: 'audit_inspection',
      confidence: 0.98,
      reasoning: 'User requested inspection or audit of existing execution records/evidence without execution.',
      explicitUrl,
      targetRunId,
    };
  }

  // 3. Autonomous Defect / Bug Creation Intent
  const defectCreateMatch = clean.match(/\b(?:log|create|file|report|open|record|add)\s+(?:a\s+|new\s+)?(?:(?:critical|high|medium|low|major|minor)\s+(?:severity\s+)?)?(?:bug|defect|issue)\b(?:\s*(?:for|about|titled|named|on|:)\s*([^\n]+))?/i);
  if (defectCreateMatch) {
    let defectSeverity: 'Critical' | 'High' | 'Medium' | 'Low' = 'High';
    if (/\bcritical\b/i.test(lower)) defectSeverity = 'Critical';
    else if (/\blow|minor\b/i.test(lower)) defectSeverity = 'Low';
    else if (/\bmedium\b/i.test(lower)) defectSeverity = 'Medium';

    const rawTitle = (defectCreateMatch[1] || '').trim().replace(/^[:\-\s]+/, '');
    const defectTitle = rawTitle.length >= 3
      ? rawTitle.slice(0, 140)
      : clean.slice(0, 120);

    return {
      intent: 'defect_creation',
      confidence: 0.96,
      reasoning: 'User requested logging a new defect in the project tracker.',
      defectTitle,
      defectSeverity,
      explicitUrl,
    };
  }

  // 4. Execution History Intent
  const isHistoryRequest =
    /\b(execution\s+history|previous\s+history|past\s+runs|previous\s+runs|history\s+of\s+runs|list\s+(all\s+)?runs|recent\s+runs|latest\s+run\s+summary)\b/i.test(lower) &&
    !/\b(run|execute)\s+(all|pending|tests)\b/i.test(lower);

  if (isHistoryRequest) {
    return {
      intent: 'execution_history',
      confidence: 0.95,
      reasoning: 'User requested past execution history and run logs.',
      explicitUrl,
      targetRunId,
    };
  }

  // 5. Defect & Failure Investigation Intent
  const isDefectRequest =
    /\b(why\s+(?:(?:are|do|does|did|is|were)\s+)?(?:(?:my|our|the|these|those)\s+)?(?:tests?|runs?|suite|checkout|login)?\s*fail(?:ed|ing|ure)?|what\s+tests?\s+failed|investigate\s+(the\s+)?(fail|defect|error|bug|issue)s?|root\s+cause\s+of\s+failure)\b/i.test(lower) ||
    (/\b(?:tests?|suites?|runs?)\b.{0,50}\bfail(?:ed|ing|ures?)\b/i.test(lower)) ||
    (/\bfail(?:ed|ing|ures?)?\b/i.test(lower) && /\b(why|what|explain|cause|reason|investigate)\b/i.test(lower));

  if (isDefectRequest && !isGeneralQaQuestion) {
    return {
      intent: 'defect_investigation',
      confidence: 0.95,
      reasoning: 'User requested an investigation into failed test cases or defect root causes.',
      explicitUrl,
      targetRunId,
    };
  }

  // 6. AI Test Review & Optimization Intent
  const isAiReviewRequest =
    !isGeneralQaQuestion &&
    /\b(review|audit|optimize|quality|duplicates?|coverage\s+gaps?|missing\s+scenarios?|improve)\b/i.test(lower) &&
    /\b(test\s+cases?|test\s+suite|suite|coverage|tests)\b/i.test(lower) &&
    !/\b(generate|create|write|draft)\b/i.test(lower) &&
    !isAskingForSavedRunEvidence;

  if (isAiReviewRequest) {
    return {
      intent: 'ai_review',
      confidence: 0.94,
      reasoning: 'User requested AI Test Review, duplicate detection, and suite optimization.',
      explicitUrl,
    };
  }

  // 6B. Autonomous Test Plan Creation Intent
  const isTestPlanCreate =
    /\b(create|make|build|add|new|draft|schedule)\s+(?:a\s+|new\s+)?test\s+plan\b/i.test(lower);

  if (isTestPlanCreate) {
    const sprintMatch = clean.match(/\b(sprint\s*[a-z0-9.\-]+|release\s*v?[0-9.\-]+|milestone\s*[a-z0-9.\-]+)\b/i);
    const planSprint = sprintMatch ? sprintMatch[1].trim() : 'Sprint 1';
    const namedMatch = clean.match(/(?:named|titled|called|for)\s+["']?([^"'\n\.\?]+)/i);
    const rawName = namedMatch ? namedMatch[1].trim() : '';
    const planName =
      rawName && rawName.length >= 3 && !/^(the\s+)?current\s+project$/i.test(rawName)
        ? (rawName.toLowerCase().includes('plan') ? rawName : `${rawName} QA Test Plan`)
        : `${planSprint} QA Test Plan`;

    return {
      intent: 'test_plan_creation',
      confidence: 0.96,
      reasoning: 'User requested creation of a structured test plan.',
      planName: planName.slice(0, 120),
      planSprint: planSprint.slice(0, 60),
    };
  }

  // 7. Repository Analysis Intent
  const isRepoAnalysis =
    /\b(analyze\s+(this\s+)?(repo|repository|codebase|source)|identify\s+(the\s+)?(main\s+)?features|scan\s+(the\s+)?(repo|codebase|repository)|discover\s+(endpoints|routes|modules))\b/i.test(lower);

  if (isRepoAnalysis) {
    return {
      intent: 'repository_analysis',
      confidence: 0.95,
      reasoning: 'User requested static repository architecture and feature discovery analysis.',
    };
  }

  // 8. Requirement Creation Intent
  const reqMatch = clean.match(/(?:create|add|new)\s+(?:a\s+)?requirement\s+(?:for|named|titled|about)?\s*[:"']?([^"'\n\.\?]+)/i);
  if (reqMatch && !/\b(test|tests|test\s*case|test\s*cases|bdd|gherkin)\b/i.test(reqMatch[1])) {
    const title = reqMatch[1].trim();
    return {
      intent: 'requirement_creation',
      confidence: 0.95,
      reasoning: 'User requested the creation of a new specification requirement.',
      requirementTitle: title,
      requirementDescription: `Specification requirement for ${title}.`,
    };
  }

  // 9. BDD Gherkin Generation Intent
  const isBddGen =
    /\b(generate|create|synthesize|write|draft)\b/i.test(lower) &&
    /\b(bdd|gherkin|given\s+when\s+then|feature\s+file)\b/i.test(lower);

  if (isBddGen) {
    const forMatch = clean.match(/for\s+["']?([^"'\n\.\?]+)/i);
    return {
      intent: 'bdd_generation',
      confidence: 0.96,
      reasoning: 'User requested generation of BDD Gherkin scenarios.',
      filterKeyword: forMatch ? forMatch[1].trim() : undefined,
    };
  }

  // 10. Test Case Generation Intent
  const isTestGen =
    /\b(generate|create|synthesize|write|draft)\s+(?:automated\s+|comprehensive\s+|new\s+)?(test\s+cases?|tests?|scenarios?)\b/i.test(lower);

  if (isTestGen) {
    const forMatch = clean.match(/for\s+["']?([^"'\n\.\?]+)/i);
    return {
      intent: 'test_generation',
      confidence: 0.95,
      reasoning: 'User requested generation of test cases or test plans.',
      filterKeyword: forMatch ? forMatch[1].trim() : undefined,
    };
  }

  // 11. Test Execution Intent (Negation-Safe)
  const hasAction = /\b(run|re-?run|execute|trigger|start|launch)\b/i.test(lower);
  const hasTarget = /\b(pending test cases|pending tests|all test cases|all tests|all cases|test cases|tests|suite|smoke tests|automation)\b/i.test(lower);
  const isAdvisoryQuestion =
    /^(which|what|how|why|should\s+i|do\s+i\s+need\s+to|tell\s+me)\b/i.test(lower) &&
    !/\b(please\s+)?(run|re-?run|execute)\s+(all|pending|the|my)\b/i.test(lower);

  if (hasAction && hasTarget && !isNegated && !isAdvisoryQuestion) {
    let filterKeyword: string | undefined = undefined;
    const filterMatch = lower.match(/(?:only\s+(?:the\s+)?|run\s+|execute\s+)([a-z0-9_\-]+)\s+(?:test|tests|test\s*cases)/i);
    if (filterMatch) {
      const candidate = filterMatch[1].trim().toLowerCase();
      if (!['all', 'pending', 'the', 'my', 'this', 'current', 'only', 'eligible', 'automated'].includes(candidate)) {
        filterKeyword = candidate;
      }
    }

    const runAll =
      /\bre-?run\b/i.test(lower) ||
      (/\b(all|every)\s+(?:of\s+)?(?:the\s+)?(?:pending\s+)?(?:test\s+cases|tests)\b/i.test(lower) &&
        !/\bpending\s+(?:test\s+cases|tests)\b/i.test(lower)) ||
      /\ball\s+(?:of\s+)?(?:the\s+)?cases\b/i.test(lower) ||
      /\b(full|entire)\s+(?:test\s+)?suite\b/i.test(lower);

    return {
      intent: 'test_execution',
      confidence: 0.96,
      reasoning: 'User explicitly requested affirmative execution of test cases.',
      filterKeyword,
      explicitUrl,
      runAll,
    };
  }

  // 12. Default to Grounded Workspace QA RAG Query
  return {
    intent: 'workspace_query',
    confidence: 0.85,
    reasoning: 'General QA or workspace RAG inquiry.',
    explicitUrl,
    targetRunId,
  };
}
