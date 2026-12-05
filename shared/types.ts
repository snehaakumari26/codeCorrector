export type SupportedLanguage =
  | 'python'
  | 'javascript'
  | 'java'
  | 'c'
  | 'cpp'
  | 'html'
  | 'css';

export type CoachingStage =
  | 'observe'      // 1. Locate symptom & line in code/error
  | 'trace'        // 2. Trace variables/state at the failure point
  | 'invariant'    // 3. Understand the broken rule/CS concept
  | 'self_fix'     // 4. Student formulates & tests their own fix
  | 'mastered';    // 5. Bug resolved & concept verified

export interface SocraticCheckpoint {
  prompt: string;
  choices?: string[];
  expectedConcept: string;
}

export interface InternalDiagnosis {
  bugCategory: string;
  rootCauseSummary: string;
  suspectedLines: number[];
  executionMismatch: string;
  conceptGap: string;
  socraticMilestones: string[];
}

export interface GuardrailAuditEntry {
  timestamp: string;
  passed: boolean;
  violations: string[];
  originalDraftPreview?: string;
  remediated: boolean;
}

export interface CoachMessage {
  id: string;
  role: 'student' | 'coach' | 'system';
  content: string;
  stage?: CoachingStage;
  hintLevel?: 1 | 2 | 3;
  microTracePrompt?: string;
  focusLines?: number[];
  timestamp: string;
  guardrailPassed?: boolean;
}

export interface RunCodeResult {
  success: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  durationMs: number;
  compileError?: boolean;
  runtimeLabel?: string;
}

export interface RuntimeCapability {
  language: SupportedLanguage;
  label: string;
  available: boolean;
  version: string;
  librariesHint: string;
}


export interface TestCase {
  id: string;
  label: string;
  kind: 'sample' | 'edge';
  runnerCode: string;
  expectedOutput: string;
}

export interface TestCaseResult {
  id: string;
  label: string;
  kind: 'sample' | 'edge';
  passed: boolean;
  expectedOutput: string;
  actualOutput: string;
  stderr?: string;
}

export interface MoocPreset {
  id: string;
  title: string;
  courseTag: string;
  language: SupportedLanguage;
  difficulty: 'Beginner' | 'Intermediate';
  problemStatement: string;
  brokenCode: string;
  initialErrorLog: string;
  expectedOutputSummary: string;
  testCases?: TestCase[];
  /** Optional HTML wrapper used when previewing CSS-only exercises */
  previewHtml?: string;
  /** Used in Guided Demo mode when no Gemini API key is configured */
  demoDiagnosis: InternalDiagnosis;
  demoHints: {
    level1: string;
    level2: string;
    level3: string;
  };
  /** Function or pattern metadata for local fallback coaching */
  demoSolutionCheck: {
    mustNotContainPatterns: string[];
    expectedStdoutIncludes: string;
  };
}

export interface CoachSessionRequest {
  presetId?: string;
  language: SupportedLanguage;
  problemStatement: string;
  code: string;
  previousCode?: string;
  errorLog: string;
  studentMessage: string;
  history: Array<{ role: 'student' | 'coach'; content: string }>;
  requestedHintLevel?: 1 | 2 | 3;
  currentStage: CoachingStage;
  existingDiagnosis?: InternalDiagnosis | null;
  apiKey?: string;
  model?: string;
}

export interface CoachSessionResponse {
  mode: 'gemini' | 'guided-demo';
  modelUsed: string;
  diagnosis: InternalDiagnosis;
  reply: string;
  nextStage: CoachingStage;
  focusLines: number[];
  microTracePrompt?: string;
  guardrailAudit: GuardrailAuditEntry;
}
