import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Play,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { MOOC_PRESETS } from '../shared/presets.js';
import type {
  CoachMessage,
  CoachSessionResponse,
  CoachingStage,
  GuardrailAuditEntry,
  InternalDiagnosis,
  RunCodeResult,
  TestCase,
  TestCaseResult,
  RuntimeCapability,
  SupportedLanguage,
} from '../shared/types.js';
import { CodeEditor } from './components/CodeEditor.js';
import { GuardrailInspector } from './components/GuardrailInspector.js';
import { LivePreview } from './components/LivePreview.js';
import { ThemeToggle } from "./components/ThemeToggle";

const DEFAULT_STARTER_CODE: Record<string, string> = {
python: "print(\"Hello, World!\")\n",
javascript: "console.log(\"Hello, World!\");\n",
java: "public class Main {\n  public static void main(String[] args) {\n    System.out.println(\"Hello, World!\");\n  }\n}\n",
c: "#include <stdio.h>\n\nint main(void) {\n  printf(\"Hello, World!\\n\");\n  return 0;\n}\n",
cpp: "#include <iostream>\n\nint main() {\n  std::cout << \"Hello, World!\\n\";\n  return 0;\n}\n",
html: "<h1>Hello, World!</h1>\n",
css: "body {\n  font-family: system-ui, sans-serif;\n  padding: 24px;\n}\n"
};

const HTML_BOILERPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Document</title>
</head>
<body>
<h1>Hello, World!</h1>
</body>
</html>
`;

function expandHtmlBoilerplateIfBang(value: string, lang: string): string {
if (lang === "html" && value.trim() === "!") {
return HTML_BOILERPLATE;
}
return value;
}

const STAGE_STEPS: Array<{ id: CoachingStage; label: string }> = [
  { id: 'observe', label: '1. Observe' },
  { id: 'trace', label: '2. Trace' },
  { id: 'invariant', label: '3. Invariant' },
  { id: 'self_fix', label: '4. Self-fix' },
  { id: 'mastered', label: 'Solved' },
];

const LANG_BADGE: Record<SupportedLanguage, string> = {
  python: 'py',
  javascript: 'js',
  java: 'java',
  c: 'c',
  cpp: 'c++',
  html: 'html',
  css: 'css',
};

function stageIndex(stage: CoachingStage): number {
  return STAGE_STEPS.findIndex((s) => s.id === stage);
}

function FormattedCoachText({ text }: { text: string }) {
  const parts = text.split(/(`[^`\n]+`)/g);
  return (
    <span className="leading-relaxed whitespace-pre-wrap">
      <div className="fixed top-3 right-3 z-50"><ThemeToggle /></div>
      {parts.map((part, idx) => {
        if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
          return (
            <code
              key={idx}
              className="mx-0.5 rounded bg-stone-100 border border-stone-200 dark:border-stone-800 px-1 py-0.5 text-[12px] font-mono text-stone-800 dark:text-white"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </span>
  );
}

export default function App() {
  const initialPreset = MOOC_PRESETS[0];

  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialPreset.id);
  const [language, setLanguage] = useState<SupportedLanguage>(initialPreset.language);
  const [problemStatement, setProblemStatement] = useState<string>(
    initialPreset.problemStatement
  );
  const [code, setCode] = useState<string>(initialPreset.brokenCode);
  const [lastCoachedCode, setLastCoachedCode] = useState<string>(initialPreset.brokenCode);
  const [lastRunCode, setLastRunCode] = useState<string>(initialPreset.brokenCode);
  const [errorLog, setErrorLog] = useState<string>(initialPreset.initialErrorLog);
  const [runResult, setRunResult] = useState<RunCodeResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [runtimes, setRuntimes] = useState<RuntimeCapability[]>([]);

  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [stage, setStage] = useState<CoachingStage>('observe');
  const [focusLines, setFocusLines] = useState<number[]>([]);
  const [diagnosis, setDiagnosis] = useState<InternalDiagnosis | null>(null);
  const [audits, setAudits] = useState<GuardrailAuditEntry[]>([]);
  const [studentInput, setStudentInput] = useState('');
  const [isCoaching, setIsCoaching] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);

  const [hasServerKey, setHasServerKey] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [selectedModel, setSelectedModel] = useState('gemini-2.5-flash');
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [lastMode, setLastMode] = useState<'gemini' | 'guided-demo'>('guided-demo');

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((data: { hasServerGeminiKey?: boolean; defaultModel?: string }) => {
        if (data.hasServerGeminiKey) {
          setHasServerKey(true);
          setLastMode('gemini');
        }
        if (data.defaultModel) {
          setSelectedModel(data.defaultModel);
        }
      })
      .catch(() => {});

    fetch('/api/runtimes')
      .then((r) => r.json())
      .then((data: { runtimes?: RuntimeCapability[] }) => {
        if (Array.isArray(data.runtimes)) {
          setRuntimes(data.runtimes);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isCoaching]);

  const handlePreviewConsole = useCallback((line: string, isError?: boolean) => {
    setErrorLog((prev) => {
      const base =
        prev === 'Click "Run" or paste an error traceback here.' ||
        prev === '(Program exited cleanly with no stdout output)'
          ? ''
          : prev;
      const formatted = isError ? `[Preview Error] ${line}` : line;
      return base ? `${base}\n${formatted}` : formatted;
    });
  }, []);

  const isGeminiConfigured = hasServerKey || apiKeyInput.trim().length > 0;
  const activeRuntime = runtimes.find((rt) => rt.language === language);

  const loadPreset = (presetId: string) => {
    if (presetId === 'custom') {
      setSelectedPresetId('custom');
      setLanguage('python');
      setProblemStatement(
        'State your question or requirement here, edit your code below, and run it to verify.'
      );
      setCode(`def average_positives(nums):
    total = 0
    for n in nums:
        if n > 0:
            total += n
    return total / len(nums)

print(average_positives([-2, -5, -1]))`);
      setLastCoachedCode('');
      setLastRunCode('');
      setErrorLog('Click "Run" or paste an error traceback here.');
      setRunResult(null);
      setMessages([]);
      setStage('observe');
      setFocusLines([]);
      setDiagnosis(null);
      setAudits([]);
      setCoachError(null);
      return;
    }

    const found = MOOC_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(found.id);
    setLanguage(found.language);
    setProblemStatement(found.problemStatement);
    setCode(found.brokenCode);
    setLastCoachedCode(found.brokenCode);
    setLastRunCode(found.brokenCode);
    setErrorLog(found.initialErrorLog);
    setRunResult(null);
    setMessages([]);
    setStage('observe');
    setFocusLines([]);
    setDiagnosis(null);
    setAudits([]);
    setCoachError(null);
  };

  const handleReset = () => {
    loadPreset(selectedPresetId);
  };

  const runCodeInSandbox = async (): Promise<{
    combinedLog: string;
    result: RunCodeResult;
  } | null> => {
    setIsRunning(true);
    setCoachError(null);
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, code }),
      });
      const data = (await res.json()) as RunCodeResult & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Execution failed');
      }
      setRunResult(data);
      setLastRunCode(code);
      if (language === 'html' || language === 'css') {
        setPreviewNonce((n) => n + 1);
      }

      const logParts: string[] = [];
      if (data.stdout) logParts.push(data.stdout);
      if (data.stderr) logParts.push(data.stderr);
      const combinedLog =
        logParts.join('\n') || '(Program exited cleanly with no stdout output)';
      setErrorLog(combinedLog);
      return { combinedLog, result: data };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to execute code';
      setCoachError(msg);
      return null;
    } finally {
      setIsRunning(false);
    }
  };

  const invokeCoach = async (options: {
    studentText: string;
    latestErrorLog?: string;
    hintLevel?: 1 | 2 | 3;
    recordStudentBubble?: boolean;
  }) => {
    // auto-starter for coach
    const effectiveCode = code.trim() ? code : ensureStarterCode();
    setIsCoaching(true);
    setCoachError(null);

    const historySnapshot = messages
      .filter((m) => m.role === 'student' || m.role === 'coach')
      .map((m) => ({
        role: m.role as 'student' | 'coach',
        content: m.content,
      }));

    if (options.recordStudentBubble !== false && options.studentText.trim()) {
      const studentMsg: CoachMessage = {
        id: `student-${Date.now()}`,
        role: 'student',
        content: options.studentText.trim(),
        hintLevel: options.hintLevel,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, studentMsg]);
    }

    try {
      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          presetId: selectedPresetId === 'custom' ? undefined : selectedPresetId,
          language,
          problemStatement,
          code: effectiveCode,
          previousCode: lastCoachedCode,
          errorLog: options.latestErrorLog ?? errorLog,
          studentMessage: options.studentText,
          history: historySnapshot,
          requestedHintLevel: options.hintLevel,
          currentStage: stage,
          existingDiagnosis: diagnosis,
          apiKey: apiKeyInput.trim() || undefined,
          model: selectedModel,
        }),
      });

      const data = (await res.json()) as CoachSessionResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Coach request failed.');
      }

      setLastMode(data.mode);
      setDiagnosis(data.diagnosis);
      setStage(data.nextStage);
      setFocusLines(data.focusLines || []);
      setAudits((prev) => [...prev, data.guardrailAudit]);
      setLastCoachedCode(code);

      const coachMsg: CoachMessage = {
        id: `coach-${Date.now()}`,
        role: 'coach',
        content: data.reply,
        stage: data.nextStage,
        hintLevel: options.hintLevel,
        microTracePrompt: data.microTracePrompt,
        focusLines: data.focusLines,
        timestamp: new Date().toISOString(),
        guardrailPassed: data.guardrailAudit.passed,
      };
      setMessages((prev) => [...prev, coachMsg]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach coach service.';
      setCoachError(msg);
    } finally {
      setIsCoaching(false);
    }
  };

  const handleRunAndCheck = async () => {
    const execution = await runCodeInSandbox();
    if (!execution) return;
    const edited = code !== lastCoachedCode;
    const prompt = edited
      ? 'I edited my code and re-ran it. How does this look?'
      : 'I ran the code and got this output/error. Where should I start looking?';

    await invokeCoach({
      studentText: prompt,
      latestErrorLog: execution.combinedLog,
    });
  };

  const handleSubmitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = studentInput.trim();
    if (!trimmed || isCoaching) return;
    setStudentInput('');
    await invokeCoach({ studentText: trimmed });
  };

  const handleHintRequest = async (level: 1 | 2 | 3) => {
    if (isCoaching) return;
    const labels: Record<1 | 2 | 3, string> = {
      1: 'Hint 1: Where should I look?',
      2: 'Hint 2: Help me trace the values.',
      3: 'Hint 3: Explain the underlying concept.',
    };
    await invokeCoach({
      studentText: labels[level],
      hintLevel: level,
    });
  };

  const currentStageIdx = stageIndex(stage);
  const currentPreset = MOOC_PRESETS.find((p) => p.id === selectedPresetId);
  const hasUnsavedEdit = code !== lastRunCode;

  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [testResults, setTestResults] = useState<Record<string, TestCaseResult>>({});
  const [isGeneratingTests, setIsGeneratingTests] = useState(false);
  const [isRunningTests, setIsRunningTests] = useState(false);
  const [testSuiteSource, setTestSuiteSource] = useState<'ai' | 'fallback' | null>(null);

  
  const ensureStarterCode = () => {
    if (code.trim()) return code;
    const fallbackStarter =
      language === 'python'
        ? 'def solve(nums, target=0):\n    # Write your solution here\n    return []\n\nprint(solve([2, 7, 11, 15], 9))\n'
        : language === 'javascript'
        ? 'function solve(nums, target = 0) {\n  // Write your solution here\n  return [];\n}\nconsole.log(solve([2, 7, 11, 15], 9));\n'
        : code;
    if (fallbackStarter && fallbackStarter.trim()) {
      setCode(fallbackStarter);
      return fallbackStarter;
    }
    return code;
  };

  const handleGenerateTestCases = async () => {
    const activeCode = ensureStarterCode();
    if (!activeCode.trim()) return;
    setIsGeneratingTests(true);
    setCoachError(null);
    try {
      const res = await fetch('/api/testcases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, problemStatement, expectedOutputSummary: currentPreset?.expectedOutputSummary || '', code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate test cases');
      setTestCases(Array.isArray(data.testCases) ? data.testCases : []);
      setTestResults({});
      setTestSuiteSource(data.source === 'ai' ? 'ai' : 'fallback');
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Failed to generate test cases');
    } finally {
      setIsGeneratingTests(false);
    }
  };

  const runTestCasesBatch = async () => {
    if (testCases.length === 0) return;
    setIsRunningTests(true);
    setCoachError(null);
    const nextResults: Record<string, TestCaseResult> = {};
    try {
      for (const tc of testCases) {
        const res = await fetch('/api/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language, code: tc.runnerCode }),
        });
        const data = (await res.json()) as RunCodeResult & { error?: string };
        const actual = (data.stdout || '').trim();
        const expected = (tc.expectedOutput || '').trim();
        const passed =
          res.ok &&
          !data.timedOut &&
          !data.compileError &&
          (data.exitCode === 0 || data.exitCode === null) &&
          (expected.length === 0 ? actual.length > 0 : actual === expected || actual.includes(expected));
        nextResults[tc.id] = {
          id: tc.id,
          label: tc.label,
          kind: tc.kind,
          passed,
          expectedOutput: expected,
          actualOutput: actual || (data.stderr ? data.stderr.trim() : '(no output)'),
          stderr: data.stderr || undefined,
        };
      }
      setTestResults(nextResults);
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Failed to run test cases');
    } finally {
      setIsRunningTests(false);
    }
  };
  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F1] dark:bg-stone-950 text-stone-900 dark:text-white">
      <header className="border-b border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-[15px] font-semibold tracking-tight text-stone-900 dark:text-white">
              codeCorrector
            </h1>
            <span className="text-stone-300 hidden sm:inline">/</span>
            <span className="text-xs text-stone-500 dark:text-stone-200 hidden sm:inline truncate">
              Multi-Language Debugging Coach (no code rewrites)
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowKeyModal(true)}
            className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-white hover:text-stone-950 transition-colors cursor-pointer shrink-0"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isGeminiConfigured ? 'bg-emerald-600' : 'bg-amber-600'
              }`}
            />
            <span>
              {isGeminiConfigured
                ? `Gemini (${selectedModel})`
                : 'Demo mode · Add Gemini key'}
            </span>
          </button>
        </div>

        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 border-t border-stone-100 flex items-center gap-1 overflow-x-auto">
          {MOOC_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => loadPreset(preset.id)}
                className={`shrink-0 py-2.5 px-3 text-xs border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-stone-900 text-stone-900 dark:text-white font-semibold'
                    : 'border-transparent text-stone-500 dark:text-stone-200 hover:text-stone-800 dark:text-white'
                }`}
              >
                <span className="font-mono text-[11px] text-stone-400 mr-1.5">
                  {LANG_BADGE[preset.language]}
                </span>
                {preset.title}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => loadPreset('custom')}
            className={`shrink-0 py-2.5 px-3 text-xs border-b-2 transition-colors cursor-pointer ${
              selectedPresetId === 'custom'
                ? 'border-stone-900 text-stone-900 dark:text-white font-semibold'
                : 'border-transparent text-stone-500 dark:text-stone-200 hover:text-stone-800 dark:text-white'
            }`}
          >
            + Custom snippet
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 border-x border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
        <section className="lg:col-span-7 flex flex-col border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-stone-800">
          <div className="px-4 sm:px-5 py-3.5 bg-[#FAF9F5] dark:bg-stone-900 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-200">
                <span className="font-semibold text-stone-900 dark:text-white">Que:</span>
                <span className="font-medium text-stone-800 dark:text-white">
                  {currentPreset ? currentPreset.courseTag : 'Custom snippet'}
                </span>
                {currentPreset && (
                  <>
                    <span>&middot;</span>
                    <span>{currentPreset.difficulty}</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Programming language"
                  value={language}
                  onChange={(e) => {
                  const nextLang = e.target.value as SupportedLanguage;
                  setLanguage(nextLang);
                  setCode(DEFAULT_STARTER_CODE[nextLang] ?? "");
                }}
                  className="rounded border border-stone-300 bg-white dark:bg-stone-900 px-2 py-1 text-xs text-stone-800 dark:text-white focus:outline-none focus:border-stone-500"
                >
                  <option value="python">Python 3</option>
                  <option value="javascript">JavaScript (Node)</option>
                  <option value="java">Java (JDK)</option>
                  <option value="c">C (gcc -std=c17 -lm)</option>
                  <option value="cpp">C++ (g++ -std=c++20 STL)</option>
                  <option value="html">HTML + JS</option>
                  <option value="css">CSS3</option>
                </select>
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white dark:bg-stone-900 px-2.5 py-1 text-xs text-stone-700 dark:text-white hover:bg-stone-50 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
            </div>

            {selectedPresetId === 'custom' ? (
              <textarea
                value={problemStatement}
                onChange={(e) => setProblemStatement(e.target.value)}
                rows={2}
                placeholder="What is the question or task for your code?"
                className="w-full rounded border border-stone-300 bg-white dark:bg-stone-900 px-3 py-2 text-xs text-stone-800 dark:text-white focus:outline-none focus:border-stone-500"
              />
            ) : (
              <p className="text-[13px] font-medium text-stone-800 dark:text-white leading-relaxed">
                <FormattedCoachText text={problemStatement} />
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-200">
              {currentPreset ? (
                <div>
                  Expected output:{' '}
                  <code className="font-mono text-stone-800 dark:text-white bg-stone-100 border border-stone-200 dark:border-stone-800 px-1.5 py-0.5 rounded">
                    {currentPreset.expectedOutputSummary}
                  </code>
                </div>
              ) : (
                <span />
              )}
              {activeRuntime && (
                <span className="font-mono text-[11px] text-stone-500 dark:text-stone-200">
                  {activeRuntime.available ? activeRuntime.version : 'runtime missing'} &middot;{' '}
                  {activeRuntime.librariesHint}
                </span>
              )}
            </div>
          </div>

          <CodeEditor
            code={code}
            language={language}
            focusLines={focusLines}
            onChange={(nextValue) =>
          setCode(expandHtmlBoilerplateIfBang(nextValue, language))
        }
            onRunShortcut={handleRunAndCheck}
          />

          <div className="px-4 sm:px-5 py-2.5 bg-[#FAF9F5] dark:bg-stone-900 border-b border-stone-200 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRunAndCheck}
                disabled={isRunning || isCoaching}
                className="inline-flex items-center gap-2 rounded-md bg-stone-900 hover:bg-stone-800 disabled:opacity-50 px-3.5 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {isRunning
                  ? 'Running...'
                  : isCoaching
                  ? 'Checking...'
                  : 'Run & Check with codeCorrector'}
              </button>

              <button
                type="button"
                onClick={runCodeInSandbox}
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white dark:bg-stone-900 hover:bg-stone-50 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-white transition-colors cursor-pointer"
              >
                Run only
              </button>
            </div>

            {hasUnsavedEdit && (
              <span className="text-xs text-amber-800">
                Modified &mdash; run to test your edit
              </span>
            )}
          </div>

          {(language === 'html' || language === 'css') && (
            <LivePreview
              language={language}
              code={code}
              previewHtml={currentPreset?.previewHtml}
              runNonce={previewNonce}
              onConsoleEvent={handlePreviewConsole}
            />
          )}

          <div className="flex-1 flex flex-col bg-[#18181B] text-zinc-200 min-h-[170px]">
            <div className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 text-[11px] text-zinc-400">
              <span>Output / Traceback (editable)</span>
              {runResult && (
                <span
                  className={`font-mono ${
                    runResult.success ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {runResult.timedOut
                    ? 'timed out'
                    : `exit ${runResult.exitCode} · ${runResult.durationMs}ms`}
                </span>
              )}
            </div>
            <textarea
              value={errorLog}
              onChange={(e) => setErrorLog(e.target.value)}
              rows={6}
              spellCheck={false}
              aria-label="Error log or execution output"
              className="flex-1 w-full resize-none bg-transparent p-4 font-mono text-xs leading-5 text-zinc-200 focus:outline-none"
            />
          </div>
                  <div className="px-4 sm:px-5 py-3 border-t border-stone-200 dark:border-stone-700 bg-[#FAF9F5] dark:bg-stone-900 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-stone-900 dark:text-white">Test Cases (Sample &amp; Edge)</span>
                {testSuiteSource && (
                  <span className="text-[11px] px-2 py-0.5 rounded border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                    {testSuiteSource === 'ai' ? 'AI Generated' : 'LeetCode Edge Fallback'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={handleGenerateTestCases} disabled={isGeneratingTests || isRunningTests} className="rounded-md border border-stone-300 dark:border-stone-600 bg-white dark:bg-stone-800 hover:bg-stone-100 dark:hover:bg-stone-700 disabled:opacity-50 px-2.5 py-1 text-xs font-medium text-stone-800 dark:text-white cursor-pointer">
                  {isGeneratingTests ? 'Generating...' : 'Generate Test Cases'}
                </button>
                <button type="button" onClick={runTestCasesBatch} disabled={testCases.length === 0 || isRunningTests || isGeneratingTests} className="rounded-md border border-stone-800 dark:border-stone-500 bg-stone-900 dark:bg-stone-700 hover:bg-stone-800 dark:hover:bg-stone-600 disabled:opacity-50 px-2.5 py-1 text-xs font-medium text-white cursor-pointer">
                  {isRunningTests ? 'Running Tests...' : `Run Test Cases (${testCases.length})`}
                </button>
              </div>
            </div>
            {testCases.length === 0 ? (
              <p className="text-xs text-stone-600 dark:text-stone-300">Click &ldquo;Generate Test Cases&rdquo; to create sample and edge test cases for this question, then run them against your code.</p>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {testCases.map((tc) => {
                  const resItem = testResults[tc.id];
                  return (
                    <div key={tc.id} className="rounded border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-800 px-3 py-2 text-xs text-stone-900 dark:text-white flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">{tc.label} <span className="text-[11px] text-stone-500 dark:text-stone-300">({tc.kind})</span></span>
                        {resItem ? (
                          <span className={resItem.passed ? 'px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-100 text-rose-900 dark:bg-rose-900 dark:text-rose-100'}>
                            {resItem.passed ? 'PASS' : 'FAIL'}
                          </span>
                        ) : (
                          <span className="text-[11px] text-stone-500 dark:text-stone-300">Ready</span>
                        )}
                      </div>
                      {resItem && (
                        <div className="text-[11px] text-stone-700 dark:text-stone-200 space-y-0.5 break-all">
                          <div>Expected: <span className="font-mono">{resItem.expectedOutput}</span></div>
                          <div>Actual: <span className="font-mono">{resItem.actualOutput}</span></div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div></section>

        <section className="lg:col-span-5 flex flex-col bg-white dark:bg-stone-900 min-h-[520px]">
          <div className="px-4 py-2.5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
              {STAGE_STEPS.map((step, idx) => {
                const isDone = idx < currentStageIdx || stage === 'mastered';
                const isCurrent = idx === currentStageIdx && stage !== 'mastered';
                return (
                  <React.Fragment key={step.id}>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        isDone
                          ? 'text-emerald-700 font-medium'
                          : isCurrent
                          ? 'text-stone-900 dark:text-white font-semibold underline decoration-stone-400 underline-offset-4'
                          : 'text-stone-400'
                      }`}
                    >
                      {isDone && <Check className="w-3 h-3" />}
                      {step.label}
                    </span>
                    {idx < STAGE_STEPS.length - 1 && (
                      <span className="text-stone-300">/</span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <span className="text-[11px] font-mono text-stone-400">
              {lastMode === 'gemini' ? 'gemini' : 'demo'}
            </span>
          </div>

          <GuardrailInspector diagnosis={diagnosis} audits={audits} />

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 ? (
              <div className="border border-stone-200 dark:border-stone-800 rounded-lg p-4 bg-[#FAF9F5] dark:bg-stone-900 space-y-3">
                <p className="text-[13px] text-stone-700 dark:text-white leading-relaxed">
                  <strong>codeCorrector</strong> inspects your code and traceback privately, then guides you through fixes with questions. I won&apos;t overwrite your file or hand out the answer.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      invokeCoach({
                        studentText: 'Help me diagnose where this bug starts.',
                      })
                    }
                    className="rounded-md bg-stone-900 hover:bg-stone-800 px-3 py-1.5 text-xs font-medium text-white transition-colors cursor-pointer"
                  >
                    Start coaching
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHintRequest(1)}
                    className="rounded-md border border-stone-300 bg-white dark:bg-stone-900 hover:bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-white transition-colors cursor-pointer"
                  >
                    Ask for first clue
                  </button>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === 'student'
                      ? 'rounded-lg bg-[#F3F2EE] dark:bg-stone-800 border border-stone-200 dark:border-stone-700 px-3.5 py-2.5 text-[13px] text-stone-800 dark:text-white'
                      : 'pl-3 border-l-2 border-stone-300 text-[13px] text-stone-800 dark:text-white space-y-2'
                  }
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-200">
                    <span className="font-semibold text-stone-700 dark:text-white">
                      {msg.role === 'student'
                        ? 'You'
                        : msg.hintLevel
                        ? `codeCorrector · Hint ${msg.hintLevel}`
                        : 'codeCorrector'}
                    </span>
                    {msg.role === 'coach' &&
                      msg.focusLines &&
                      msg.focusLines.length > 0 && (
                        <span className="font-mono text-amber-800">
                          lines {msg.focusLines.join(', ')}
                        </span>
                      )}
                  </div>

                  <div>
                    <FormattedCoachText text={msg.content} />
                  </div>

                  {msg.microTracePrompt && msg.role === 'coach' && (
                    <div className="rounded border border-stone-200 dark:border-stone-800 bg-[#FAF9F5] dark:bg-stone-900 px-3 py-2 text-xs text-stone-700 dark:text-white">
                      <span className="font-semibold text-stone-900 dark:text-white">Trace check: </span>
                      <FormattedCoachText text={msg.microTracePrompt} />
                    </div>
                  )}
                </div>
              ))
            )}

            {stage === 'mastered' && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-950 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Solved &mdash; your code produces the expected output.
                </div>
                {diagnosis?.conceptGap && (
                  <p className="text-emerald-900/80">
                    Takeaway: {diagnosis.conceptGap}.
                  </p>
                )}
              </div>
            )}

            {isCoaching && (
              <div className="text-xs text-stone-500 dark:text-stone-200 font-mono">
                codeCorrector analyzing trace...
              </div>
            )}

            {coachError && (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{coachError}</span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-stone-200 dark:border-stone-800 bg-[#FAF9F5] dark:bg-stone-900 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap text-[11px] text-stone-500 dark:text-stone-200">
              <span>Hints:</span>
              {([1, 2, 3] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  disabled={isCoaching}
                  onClick={() => handleHintRequest(lvl)}
                  className="rounded border border-stone-300 bg-white dark:bg-stone-900 hover:bg-stone-100 disabled:opacity-50 px-2 py-0.5 text-stone-700 dark:text-white transition-colors cursor-pointer"
                >
                  {lvl === 1 ? '1. Where to look' : lvl === 2 ? '2. Trace values' : '3. Concept'}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmitMessage} className="flex items-center gap-2">
              <input
                type="text"
                value={studentInput}
                onChange={(e) => setStudentInput(e.target.value)}
                placeholder="Write what you notice or ask codeCorrector..."
                disabled={isCoaching}
                className="flex-1 rounded-md border border-stone-300 bg-white dark:bg-stone-900 px-3 py-2 text-xs sm:text-[13px] text-stone-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:border-stone-600"
              />
              <button
                type="submit"
                disabled={isCoaching || !studentInput.trim()}
                aria-label="Send message to codeCorrector"
                className="inline-flex items-center justify-center rounded-md bg-stone-900 hover:bg-stone-800 disabled:opacity-40 px-3 py-2 text-white transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </section>
      </main>

      {showKeyModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-white">
                Gemini API settings for codeCorrector
              </h2>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="text-stone-400 hover:text-stone-700 dark:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-stone-600 dark:text-stone-100 leading-relaxed">
              {hasServerKey
                ? 'A server GEMINI_API_KEY is active. You can override it for this browser session below.'
                : 'Add a Gemini API key to enable live Socratic coaching on any arbitrary code. Kept in memory for this session only.'}
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-100 mb-1">
                  API Key
                </label>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={hasServerKey ? 'Using server .env key' : 'AIza...'}
                  className="w-full rounded border border-stone-300 bg-white dark:bg-stone-900 px-3 py-2 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-stone-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-100 mb-1">
                  Model
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full rounded border border-stone-300 bg-white dark:bg-stone-900 px-3 py-2 text-xs text-stone-900 dark:text-white focus:outline-none focus:border-stone-600"
                >
                  <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                  <option value="gemini-2.5-pro">gemini-2.5-pro</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {apiKeyInput && (
                <button
                  type="button"
                  onClick={() => setApiKeyInput('')}
                  className="rounded border border-stone-300 px-3 py-1.5 text-xs text-stone-700 dark:text-white hover:bg-stone-50 cursor-pointer"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded bg-stone-900 hover:bg-stone-800 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
