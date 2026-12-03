import { describe, expect, it } from 'vitest';
import { MOOC_PRESETS } from '../../shared/presets.js';
import { runCoachTurn } from '../coachAgent.js';
import { executeStudentCode } from '../codeRunner.js';
import { evaluateAntiSpoilerGuardrail } from '../guardrail.js';
describe('Zero-Spoiler Anti-Cheat Guardrail', () => {
    const sampleCode = MOOC_PRESETS[0].brokenCode;
    const sampleErr = MOOC_PRESETS[0].initialErrorLog;
    it('allows Socratic guidance referencing existing student tokens', () => {
        const draft = 'Look at line 4 where `readings[i + 1]` is evaluated. When `i` reaches the last index, what does `IndexError` tell you about that lookup?';
        const check = evaluateAntiSpoilerGuardrail(draft, sampleCode, sampleErr);
        expect(check.passed).toBe(true);
        expect(check.violations).toHaveLength(0);
    });
    it('blocks fenced code blocks containing corrected code', () => {
        const draft = 'You should fix the loop like this:\n```python\nfor i in range(1, len(readings) - 1):\n    pass\n```';
        const check = evaluateAntiSpoilerGuardrail(draft, sampleCode, sampleErr);
        expect(check.passed).toBe(false);
        expect(check.violations.length).toBeGreaterThan(0);
        expect(check.sanitizedText).not.toContain('range(1, len(readings) - 1)');
    });
    it('blocks novel inline code syntax not present in student code', () => {
        const draft = 'Try using `range(1, len(readings) - 1)` so it skips the edge elements.';
        const check = evaluateAntiSpoilerGuardrail(draft, sampleCode, sampleErr);
        expect(check.passed).toBe(false);
        expect(check.sanitizedText).not.toContain('range(1, len(readings) - 1)');
    });
    it('blocks explicit replacement instructions', () => {
        const draft = 'Just replace `var i` with `let i` inside your loop header.';
        const check = evaluateAntiSpoilerGuardrail(draft, MOOC_PRESETS[3].brokenCode, MOOC_PRESETS[3].initialErrorLog);
        expect(check.passed).toBe(false);
    });
});
describe('Sandboxed Student Code Runner', () => {
    it('reproduces the Python IndexError in preset 1', async () => {
        const preset = MOOC_PRESETS[0];
        const result = await executeStudentCode('python', preset.brokenCode);
        expect(result.success).toBe(false);
        expect(result.stderr).toContain('IndexError');
    });
    it('executes valid fixed Python code and returns stdout', async () => {
        const fixed = `def count_peaks(readings):
    peaks = 0
    for i in range(1, len(readings) - 1):
        if readings[i] > readings[i - 1] and readings[i] > readings[i + 1]:
            peaks += 1
    return peaks

print("Peaks found:", count_peaks([1, 5, 2, 6, 8]))`;
        const result = await executeStudentCode('python', fixed);
        expect(result.success).toBe(true);
        expect(result.stdout).toBe('Peaks found: 1');
    });
    it('executes JavaScript code and captures output', async () => {
        const result = await executeStudentCode('javascript', MOOC_PRESETS[2].brokenCode);
        expect(result.success).toBe(true);
        expect(result.stdout).toContain('226359');
    });
    it('kills infinite loops within timeout', async () => {
        const result = await executeStudentCode('javascript', 'while (true) {}');
        expect(result.success).toBe(false);
        expect(result.timedOut).toBe(true);
    }, 8000);
});
describe('Agentic Coach (Guided Demo Engine)', () => {
    it('diagnoses root bug and returns zero-spoiler Socratic guidance', async () => {
        const preset = MOOC_PRESETS[1];
        const res = await runCoachTurn({
            presetId: preset.id,
            language: preset.language,
            problemStatement: preset.problemStatement,
            code: preset.brokenCode,
            errorLog: preset.initialErrorLog,
            studentMessage: 'Why does 30 stay in the list?',
            history: [],
            currentStage: 'observe',
        });
        expect(res.mode).toBe('guided-demo');
        expect(res.diagnosis.bugCategory).toContain('Mutating');
        expect(res.guardrailAudit.passed).toBe(true);
        expect(res.reply).not.toContain('scores[:]');
        expect(res.reply).not.toContain('```');
    });
    it('recognizes when a student fixes the bug themselves and marks mastered', async () => {
        const preset = MOOC_PRESETS[2];
        const fixedCode = preset.brokenCode.replace('items[i].price', 'Number(items[i].price)');
        const res = await runCoachTurn({
            presetId: preset.id,
            language: preset.language,
            problemStatement: preset.problemStatement,
            code: fixedCode,
            previousCode: preset.brokenCode,
            errorLog: 'Final Total: 45',
            studentMessage: 'I converted the price string to a number and re-ran it!',
            history: [{ role: 'coach', content: 'Check the type of items[i].price' }],
            currentStage: 'self_fix',
        });
        expect(res.nextStage).toBe('mastered');
        expect(res.guardrailAudit.passed).toBe(true);
    });
    it('dynamically diagnoses newly introduced SyntaxError while editing a preset', async () => {
        const preset = MOOC_PRESETS[0];
        const brokenEdit = preset.brokenCode.replace('range(len(readings)):', 'range(len(readings))');
        const res = await runCoachTurn({
            presetId: preset.id,
            language: preset.language,
            problemStatement: preset.problemStatement,
            code: brokenEdit,
            previousCode: preset.brokenCode,
            errorLog: '  File "solution.py", line 3\n    for i in range(len(readings))\n                                  ^\nSyntaxError: expected \':\'',
            studentMessage: 'I edited my code and got a new error.',
            history: [{ role: 'coach', content: 'Check line 4.' }],
            currentStage: 'observe',
        });
        expect(res.diagnosis.bugCategory).toBe('Syntax / Compiler Error');
        expect(res.diagnosis.suspectedLines).toContain(3);
        expect(res.guardrailAudit.passed).toBe(true);
    });
});
