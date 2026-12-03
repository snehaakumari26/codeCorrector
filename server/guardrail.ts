import type { GuardrailAuditEntry } from '../shared/types.js';

export interface GuardrailCheckResult {
  passed: boolean;
  violations: string[];
  sanitizedText: string;
}

const CODE_SYNTAX_PATTERN = /[()[\]{}=+\-*/;<>]|=>|\b(def|return|function|const|let|var|for|while|if|elif|else|import|lambda)\b/;

const DIRECT_FIX_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /```[\s\S]*?```/g,
    reason: 'Contains a fenced code block, which risks revealing corrected syntax.',
  },
  {
    pattern: /(?:here(?:'s| is) the (?:fixed|corrected|working) (?:code|solution|version)|corrected code:|fixed version:)/i,
    reason: 'Uses direct solution-reveal phrasing.',
  },
  {
    pattern: /(?:change|replace|rewrite|update)\s+`[^`]+`\s+(?:to|with)\s+`[^`]+`/i,
    reason: 'Gives an explicit token-for-token code replacement instruction.',
  },
  {
    pattern: /(?:instead of|rather than)\s+`[^`]+`\s*,?\s*(?:write|use|try)\s+`[^`]+`/i,
    reason: 'Provides an explicit replacement code snippet.',
  },
  {
    pattern: /^(?:\+|-)\s*(?:def |for |if |while |return |let |const |var |print\(|console\.)/m,
    reason: 'Contains diff-style patch lines.',
  },
];

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function isTokenPresentInStudentContext(
  token: string,
  studentCode: string,
  errorLog: string
): boolean {
  const normToken = normalizeWhitespace(token);
  if (!normToken) return true;

  const normCode = normalizeWhitespace(studentCode);
  const normErr = normalizeWhitespace(errorLog);
  if (normCode.includes(normToken) || normErr.includes(normToken)) {
    return true;
  }

  // Allow pure simple identifiers (e.g. `scores`, `i`, `subtotal`, `IndexError`)
  if (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(normToken)) {
    return true;
  }

  // Allow plain numbers or simple quoted output strings without code operators
  if (/^["'][^"'()[\]{}=;]+["']$/.test(normToken) || /^-?\d+(?:\.\d+)?$/.test(normToken)) {
    return true;
  }

  return false;
}

/**
 * Inspects a coach reply (and optional micro-trace prompt) to guarantee the
 * coach never writes corrected syntax, code patches, or replacement snippets
 * that do not already exist verbatim in the student's broken code or error log.
 */
export function evaluateAntiSpoilerGuardrail(
  coachText: string,
  studentCode: string,
  errorLog: string
): GuardrailCheckResult {
  const violations: string[] = [];

  for (const { pattern, reason } of DIRECT_FIX_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(coachText)) {
      violations.push(reason);
    }
  }

  // Inspect every inline backtick span for novel code syntax
  const inlineCodeMatches = coachText.matchAll(/`([^`\n]+)`/g);
  for (const match of inlineCodeMatches) {
    const snippet = match[1];
    if (
      CODE_SYNTAX_PATTERN.test(snippet) &&
      !isTokenPresentInStudentContext(snippet, studentCode, errorLog)
    ) {
      violations.push(
        `Contains novel code syntax (\`${snippet}\`) not present in the student's existing code or error log.`
      );
    }
  }

  const passed = violations.length === 0;
  const sanitizedText = passed
    ? coachText
    : applyDeterministicSanitizer(coachText, studentCode, errorLog);

  return {
    passed,
    violations,
    sanitizedText,
  };
}

export function applyDeterministicSanitizer(
  coachText: string,
  studentCode: string,
  errorLog: string
): string {
  // Strip fenced code blocks completely
  let cleaned = coachText.replace(/```[\s\S]*?```/g, '[code block withheld by Socratic guardrail]');

  // Replace explicit "change X to Y" style instructions
  cleaned = cleaned.replace(
    /(?:change|replace|rewrite|update)\s+(`[^`]+`)\s+(?:to|with)\s+`[^`]+`/gi,
    're-examine $1 and reason about what behavior you actually want there'
  );
  cleaned = cleaned.replace(
    /(?:instead of|rather than)\s+(`[^`]+`)\s*,?\s*(?:write|use|try)\s+`[^`]+`/gi,
    'think carefully about whether $1 behaves the way you expect'
  );

  // Redact any novel inline code snippets that look like synthetic code
  cleaned = cleaned.replace(/`([^`\n]+)`/g, (full, snippet: string) => {
    if (
      CODE_SYNTAX_PATTERN.test(snippet) &&
      !isTokenPresentInStudentContext(snippet, studentCode, errorLog)
    ) {
      return '[the corrected expression you need to construct]';
    }
    return full;
  });

  // Remove diff-style patch lines
  cleaned = cleaned
    .split('\n')
    .filter((line) => !/^(?:\+|-)\s*(?:def |for |if |while |return |let |const |var |print\(|console\.)/.test(line))
    .join('\n')
    .trim();

  return cleaned;
}

export function createAuditEntry(
  check: GuardrailCheckResult,
  rawDraft: string,
  remediated: boolean
): GuardrailAuditEntry {
  return {
    timestamp: new Date().toISOString(),
    passed: check.passed,
    violations: check.violations,
    originalDraftPreview: check.passed ? undefined : rawDraft.slice(0, 220),
    remediated,
  };
}
