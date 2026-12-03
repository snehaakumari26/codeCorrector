import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ShieldCheck } from 'lucide-react';
import type { GuardrailAuditEntry, InternalDiagnosis } from '../../shared/types.js';

interface GuardrailInspectorProps {
  diagnosis: InternalDiagnosis | null;
  audits: GuardrailAuditEntry[];
}

export const GuardrailInspector: React.FC<GuardrailInspectorProps> = ({
  diagnosis,
  audits,
}) => {
  const [revealed, setRevealed] = useState(false);

  const blockedCount = audits.filter((a) => !a.passed).length;

  return (
    <div className="border-b border-stone-200 bg-[#FAF9F5] text-xs">
      <button
        type="button"
        onClick={() => setRevealed((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-4 py-2 text-left hover:bg-stone-100/80 transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 text-stone-600">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>
            No-code guardrail active
            {audits.length > 0 && (
              <span className="text-stone-400">
                {' '}
                &middot; {audits.length} {audits.length === 1 ? 'reply' : 'replies'} checked
                {blockedCount > 0 ? ` (${blockedCount} redacted)` : ''}
              </span>
            )}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 shrink-0">
          {revealed ? 'Hide inspector' : 'Inspector'}
          {revealed ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
        </span>
      </button>

      {revealed && (
        <div className="px-4 pb-3 pt-2 border-t border-stone-200 space-y-2.5 bg-white">
          <p className="text-[11px] text-stone-500">
            Internal diagnosis (hidden from students during coaching) &amp; syntax-leak audit.
          </p>

          {diagnosis ? (
            <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[11px] border border-stone-200 rounded-md p-2.5 bg-[#FAF9F5]">
              <dt className="text-stone-500 font-medium">Category</dt>
              <dd className="text-stone-900 font-medium">{diagnosis.bugCategory}</dd>
              <dt className="text-stone-500 font-medium">Root cause</dt>
              <dd className="text-stone-700 leading-relaxed">{diagnosis.rootCauseSummary}</dd>
              <dt className="text-stone-500 font-medium">Concept</dt>
              <dd className="text-stone-700">{diagnosis.conceptGap}</dd>
              <dt className="text-stone-500 font-medium">Lines</dt>
              <dd className="font-mono text-stone-700">
                {diagnosis.suspectedLines.join(', ') || '—'}
              </dd>
            </dl>
          ) : (
            <p className="text-[11px] text-stone-400 italic">
              No diagnosis recorded yet. Run code or start a coaching turn.
            </p>
          )}

          {audits.length > 0 && (
            <div className="max-h-28 overflow-y-auto space-y-1">
              {audits.map((entry, idx) => (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="flex items-start justify-between gap-2 text-[11px] py-1 border-b border-stone-100 last:border-0"
                >
                  <span className={entry.passed ? 'text-stone-600' : 'text-amber-800'}>
                    Turn {idx + 1}:{' '}
                    {entry.passed
                      ? 'passed (no code leaks)'
                      : `blocked & rewritten (${entry.violations.join('; ')})`}
                  </span>
                  <span className="font-mono text-[10px] text-stone-400 shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
