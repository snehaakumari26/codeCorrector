import { GoogleGenAI, Type } from '@google/genai';
import { MOOC_PRESETS } from '../shared/presets.js';
import { applyDeterministicSanitizer, createAuditEntry, evaluateAntiSpoilerGuardrail, } from './guardrail.js';
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
function addLineNumbers(code) {
    return code
        .split('\n')
        .map((line, idx) => `${idx + 1}: ${line}`)
        .join('\n');
}
function summarizeCodeDiff(previousCode, currentCode) {
    if (!previousCode || previousCode === currentCode) {
        return 'No code edits since the previous turn.';
    }
    const prevLines = previousCode.split('\n');
    const currLines = currentCode.split('\n');
    const maxLen = Math.max(prevLines.length, currLines.length);
    const changed = [];
    for (let i = 0; i < maxLen; i++) {
        const before = prevLines[i];
        const after = currLines[i];
        if (before !== after) {
            changed.push(`Line ${i + 1}: "${before ?? '<none>'}" -> "${after ?? '<deleted>'}"`);
        }
    }
    return changed.length > 0
        ? `Student edited ${changed.length} line(s):\n${changed.slice(0, 8).join('\n')}`
        : 'Code whitespace or formatting changed.';
}
async function runGeminiDiagnosis(ai, model, req) {
    const response = await ai.models.generateContent({
        model,
        contents: [
            `Language: ${req.language}`,
            `Problem Statement:\n${req.problemStatement || 'Not provided — infer intent from code and error log.'}`,
            `Student Source Code (with line numbers):\n${addLineNumbers(req.code)}`,
            `Error Log / Execution Output:\n${req.errorLog || 'No error log provided; inspect for logical bugs.'}`,
        ].join('\n\n'),
        config: {
            systemInstruction: 'You are an internal CS pedagogy diagnostic engine. Analyze the student code and error log to identify the exact root logical bug, affected line numbers, execution mismatch, underlying CS concept gap, and a 4-step Socratic coaching plan. This internal diagnosis will be used by a tutor agent that is strictly forbidden from writing corrected code.',
            responseMimeType: 'application/json',
            temperature: 0.2,
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    bugCategory: { type: Type.STRING },
                    rootCauseSummary: { type: Type.STRING },
                    suspectedLines: {
                        type: Type.ARRAY,
                        items: { type: Type.INTEGER },
                    },
                    executionMismatch: { type: Type.STRING },
                    conceptGap: { type: Type.STRING },
                    socraticMilestones: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                    },
                },
                required: [
                    'bugCategory',
                    'rootCauseSummary',
                    'suspectedLines',
                    'executionMismatch',
                    'conceptGap',
                    'socraticMilestones',
                ],
            },
        },
    });
    const raw = response.text?.trim();
    if (!raw) {
        throw new Error('Gemini diagnosis returned empty output.');
    }
    return JSON.parse(raw);
}
const TUTOR_SYSTEM_INSTRUCTION = `You are codeCorrector, a patient, insightful MOOC coding coach across Python, JavaScript, Java, C, C++, HTML, and CSS.

ABSOLUTE NON-NEGOTIABLE RULES:
1. You are STRICTLY FORBIDDEN from editing the student's code or writing corrected code syntax for them.
2. NEVER output markdown code blocks (\`\`\`), diffs, patches, or rewritten lines of code.
3. NEVER write corrected expressions, fixed function calls, fixed loop conditions, or replacement syntax inside backticks or prose (e.g., never tell them "replace X with Y" or give them the fixed expression).
4. You MAY reference short identifiers or broken expressions that ALREADY exist verbatim in the student's code or error log (e.g., \`readings[i + 1]\` or \`IndexError\`) so they know where to look.
5. Keep each coaching turn concise (2-4 sentences + 1 targeted Socratic question or micro-trace exercise).
6. If the student edited their code and the error log / output shows they solved the bug cleanly, celebrate specifically what reasoning worked, set nextStage to "mastered", and summarize the transferable debugging principle (without writing code).

Hint Levels (if requestedHintLevel is specified):
- Level 1 (Location Nudge): Point the student toward the relevant region/line and ask what they notice.
- Level 2 (State Trace): Ask the student to trace concrete variable values right at the failure step.
- Level 3 (Concept Refresher): Explain the underlying CS concept or invariant in plain English (zero code syntax) and ask how they could apply it.`;
async function runGeminiTutor(ai, model, req, diagnosis) {
    const historyBlock = req.history.length > 0
        ? req.history
            .slice(-8)
            .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
            .join('\n')
        : 'None yet (this is the start of the session).';
    const diffSummary = summarizeCodeDiff(req.previousCode, req.code);
    const prompt = [
        `INTERNAL DIAGNOSIS (DO NOT REVEAL DIRECTLY AS CODE):`,
        JSON.stringify(diagnosis, null, 2),
        `CURRENT STAGE: ${req.currentStage}`,
        `REQUESTED HINT LEVEL: ${req.requestedHintLevel ?? 'None (normal Socratic turn)'}`,
        `PROBLEM STATEMENT:\n${req.problemStatement || 'General debugging session'}`,
        `STUDENT CODE (line numbered):\n${addLineNumbers(req.code)}`,
        `CODE DIFF SINCE LAST TURN:\n${diffSummary}`,
        `LATEST ERROR LOG / STDOUT:\n${req.errorLog || '(empty)'}`,
        `CONVERSATION HISTORY:\n${historyBlock}`,
        `STUDENT INPUT:\n${req.studentMessage || 'Please help me debug this without giving away the answer.'}`,
    ].join('\n\n');
    const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
            systemInstruction: TUTOR_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            temperature: 0.35,
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    reply: { type: Type.STRING },
                    nextStage: {
                        type: Type.STRING,
                        enum: ['observe', 'trace', 'invariant', 'self_fix', 'mastered'],
                    },
                    focusLines: {
                        type: Type.ARRAY,
                        items: { type: Type.INTEGER },
                    },
                    microTracePrompt: { type: Type.STRING },
                },
                required: ['reply', 'nextStage', 'focusLines'],
            },
        },
    });
    const raw = response.text?.trim();
    if (!raw) {
        throw new Error('Gemini tutor returned empty output.');
    }
    return JSON.parse(raw);
}
async function remediateSpoilerWithGemini(ai, model, draftReply, violations, req, diagnosis) {
    const response = await ai.models.generateContent({
        model,
        contents: [
            `Your previous coaching draft was BLOCKED by the Zero-Spoiler Guardrail for these reasons:`,
            violations.map((v) => `- ${v}`).join('\n'),
            `BLOCKED DRAFT:\n${draftReply}`,
            `STUDENT CODE:\n${req.code}`,
            `CONCEPT GAP TO TEACH: ${diagnosis.conceptGap}`,
            `Rewrite the coaching message so it preserves the pedagogical intent, removes ALL fenced code blocks and ALL novel syntax/fixes, and asks ONE clear Socratic question.`,
        ].join('\n\n'),
        config: {
            systemInstruction: TUTOR_SYSTEM_INSTRUCTION,
            temperature: 0.2,
        },
    });
    return response.text?.trim() || applyDeterministicSanitizer(draftReply, req.code, req.errorLog);
}
function advanceStage(current) {
    switch (current) {
        case 'observe':
            return 'trace';
        case 'trace':
            return 'invariant';
        case 'invariant':
            return 'self_fix';
        case 'self_fix':
            return 'self_fix';
        case 'mastered':
            return 'mastered';
    }
}
function inferCustomDiagnosis(req) {
    const err = req.errorLog || '';
    const lineMatch = err.match(/line\s+(\d+)/i) ||
        err.match(/\.(?:py|mjs|cjs|java|c|cpp):(\d+)(?::\d+)?/i) ||
        err.match(/:(\d+)(?::\d+)?/);
    const suspectedLine = lineMatch ? [Number(lineMatch[1])] : [1];
    const lastErrLine = err
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(-1)[0] || 'output mismatch';
    let bugCategory = 'Logical or Runtime Failure';
    let conceptGap = 'Control flow, variable state invariants, and boundary conditions';
    let executionMismatch = 'Runtime state diverges from your assumption right before or at the highlighted line.';
    if (/IndentationError/i.test(err)) {
        bugCategory = 'Python Indentation Error';
        conceptGap = 'Consistent whitespace block structure for functions, loops, and conditionals';
        executionMismatch = `Python could not parse the block nesting around line ${suspectedLine[0]}.`;
    }
    else if (/SyntaxError|expected|error:/i.test(err) && !/TypeError|IndexError/i.test(err)) {
        bugCategory = 'Syntax / Compiler Error';
        conceptGap = 'Matching delimiters, semicolons, types, or statement structure';
        executionMismatch = `The compiler or parser rejected the code around line ${suspectedLine[0]} (${lastErrLine}).`;
    }
    else if (/ZeroDivisionError|division by zero/i.test(err)) {
        bugCategory = 'Division by Zero';
        conceptGap = 'Guarding denominators against empty collections or zero counts before dividing';
        executionMismatch = `Line ${suspectedLine[0]} attempts a division when the divisor evaluates to 0.`;
    }
    else if (/IndexError|ArrayIndexOutOfBoundsException|out_of_range|out of range|Cannot read properties of undefined/i.test(err)) {
        bugCategory = 'Boundary / Indexing Error';
        conceptGap = 'Valid collection bounds and checking indices before access';
        executionMismatch = `Line ${suspectedLine[0]} accesses a position or property that does not exist.`;
    }
    else if (/NullPointerException/i.test(err)) {
        bugCategory = 'Null Reference Dereference';
        conceptGap = 'Initializing object references and checking for null before calling methods';
        executionMismatch = `Line ${suspectedLine[0]} dereferences a null object reference.`;
    }
    else if (/TypeError|NaN|incompatible types/i.test(err)) {
        bugCategory = 'Type Mismatch / Coercion Error';
        conceptGap = 'Ensuring operands and return values match the expected data types';
        executionMismatch = `An operation around line ${suspectedLine[0]} received a value of an incompatible type (${lastErrLine}).`;
    }
    else if (/RecursionError|Maximum call stack|StackOverflowError/i.test(err)) {
        bugCategory = 'Unbounded Recursion';
        conceptGap = 'Ensuring recursive calls progress strictly toward a reachable base case';
        executionMismatch = 'Recursive calls repeat without hitting a terminating base case.';
    }
    else if (/NameError|ReferenceError|cannot find symbol|undeclared/i.test(err)) {
        bugCategory = 'Scope or Undefined Identifier';
        conceptGap = 'Variable declaration scope, imports, and spelling consistency';
        executionMismatch = `An identifier referenced near line ${suspectedLine[0]} is not defined in this scope (${lastErrLine}).`;
    }
    else if (/missing a CSS unit|gap.*display/i.test(err)) {
        bugCategory = 'CSS Unit / Layout Rule Issue';
        conceptGap = 'Valid CSS length units and flex/grid formatting contexts';
        executionMismatch = `The browser drops or ignores a rule around line ${suspectedLine[0]}.`;
    }
    return {
        bugCategory,
        rootCauseSummary: `Failure detected around line ${suspectedLine[0]} based on the reported output/log (${lastErrLine}).`,
        suspectedLines: suspectedLine,
        executionMismatch,
        conceptGap,
        socraticMilestones: [
            `Inspect line ${suspectedLine[0]} and identify every variable, operator, or delimiter evaluated there.`,
            'Trace the exact runtime values on the iteration or call immediately before failure.',
            `Connect the failure to ${conceptGap.toLowerCase()}.`,
            'Modify your logic and re-run to verify the invariant holds.',
        ],
    };
}
function runGuidedDemoCoach(req) {
    const preset = MOOC_PRESETS.find((p) => p.id === req.presetId);
    const hasNewSyntaxOrRuntimeError = Boolean(req.errorLog) &&
        /(SyntaxError|IndentationError|NameError|ReferenceError|ZeroDivisionError|NullPointerException|cannot find symbol|error:)/i.test(req.errorLog);
    // If the student introduced a brand-new syntax/name/zero-division error while editing a preset,
    // diagnose that new error dynamically instead of reusing the original preset diagnosis.
    const diagnosis = preset && !hasNewSyntaxOrRuntimeError
        ? preset.demoDiagnosis
        : hasNewSyntaxOrRuntimeError
            ? inferCustomDiagnosis(req)
            : req.existingDiagnosis && req.previousCode === req.code
                ? req.existingDiagnosis
                : inferCustomDiagnosis(req);
    // Check if student successfully fixed a preset!
    if (preset) {
        const hasExpected = req.errorLog.includes(preset.demoSolutionCheck.expectedStdoutIncludes);
        const hasNoDisallowed = preset.demoSolutionCheck.mustNotContainPatterns.every((pat) => !req.errorLog.includes(pat));
        const hasRuntimeError = /(Traceback|Error:|SyntaxError|ReferenceError|TypeError|IndexError|Exception|error:|timed out|missing a CSS unit)/i.test(req.errorLog);
        if (hasExpected && hasNoDisallowed && !hasRuntimeError) {
            return {
                diagnosis,
                draft: {
                    reply: `Nice debugging! Your updated code produced the expected result cleanly without triggering the original ${diagnosis.bugCategory.toLowerCase()}. Take a moment to lock in the takeaway: ${diagnosis.conceptGap}. How would you explain what went wrong in one sentence to a classmate?`,
                    nextStage: 'mastered',
                    focusLines: [],
                    microTracePrompt: `Explain in your own words why the original code failed on "${diagnosis.conceptGap}".`,
                },
            };
        }
    }
    else if (req.previousCode &&
        req.previousCode !== req.code &&
        req.errorLog &&
        !/(Traceback|Error:|Exception|error:|mismatch|timed out|missing a CSS unit)/i.test(req.errorLog)) {
        return {
            diagnosis,
            draft: {
                reply: `Your latest edit ran without errors! Double-check whether the printed output satisfies every edge case in your problem statement, especially around ${diagnosis.conceptGap.toLowerCase()}.`,
                nextStage: 'mastered',
                focusLines: [],
            },
        };
    }
    // Handle explicit hint ladder
    if (preset && req.requestedHintLevel) {
        const hintMap = {
            1: preset.demoHints.level1,
            2: preset.demoHints.level2,
            3: preset.demoHints.level3,
        };
        const stageByHint = {
            1: 'observe',
            2: 'trace',
            3: 'invariant',
        };
        return {
            diagnosis,
            draft: {
                reply: hintMap[req.requestedHintLevel],
                nextStage: stageByHint[req.requestedHintLevel],
                focusLines: diagnosis.suspectedLines,
                microTracePrompt: req.requestedHintLevel === 2
                    ? diagnosis.socraticMilestones[1]
                    : undefined,
            },
        };
    }
    // Detect if student edited code and re-ran, but still has an issue
    const codeEdited = Boolean(req.previousCode && req.previousCode !== req.code);
    if (codeEdited) {
        return {
            diagnosis,
            draft: {
                reply: `I see you updated your code and re-ran it! Look closely at the new output around line ${diagnosis.suspectedLines[0] ?? 1}: ${diagnosis.executionMismatch} Based on what changed in the output, what assumption in your logic still isn't holding?`,
                nextStage: req.currentStage === 'observe' ? 'trace' : advanceStage(req.currentStage),
                focusLines: diagnosis.suspectedLines,
                microTracePrompt: diagnosis.socraticMilestones[1],
            },
        };
    }
    // Stage-based Socratic progression
    const msg = req.studentMessage.trim();
    if (!msg || req.history.length === 0) {
        return {
            diagnosis,
            draft: {
                reply: `Let's debug this together step by step—I won't rewrite your code, because building your own mental trace is where the skill clicks. Looking at line ${diagnosis.suspectedLines.join(', ')} and your output, what specific mismatch or failure happens right at that point?`,
                nextStage: 'observe',
                focusLines: diagnosis.suspectedLines,
                microTracePrompt: diagnosis.socraticMilestones[0],
            },
        };
    }
    const nextStage = advanceStage(req.currentStage);
    const milestoneIdx = nextStage === 'trace' ? 1 : nextStage === 'invariant' ? 2 : 3;
    const stageReplies = {
        observe: `Good start. Focus on line ${diagnosis.suspectedLines.join(', ')}. Which variable or expression is evaluated right when the behavior diverges from what you expected?`,
        trace: `You're looking in the right place! Now let's trace the execution state manually: ${diagnosis.socraticMilestones[1] ?? diagnosis.executionMismatch} What concrete values do the key variables hold right at that moment?`,
        invariant: `That trace reveals the core issue (${diagnosis.bugCategory}). Think about the underlying rule here: ${diagnosis.conceptGap}. What condition or design invariant is currently being violated?`,
        self_fix: `You've pinpointed the root cause! Now translate that insight into your own edit in the code editor on the left, then click "Run & Check" to test your hypothesis.`,
        mastered: `Great job working through the trace and fixing the bug yourself!`,
    };
    return {
        diagnosis,
        draft: {
            reply: stageReplies[nextStage],
            nextStage,
            focusLines: diagnosis.suspectedLines,
            microTracePrompt: diagnosis.socraticMilestones[milestoneIdx],
        },
    };
}
export async function runCoachTurn(req) {
    const effectiveKey = req.apiKey?.trim() ||
        process.env.GEMINI_API_KEY?.trim() ||
        process.env.GOOGLE_API_KEY?.trim() ||
        '';
    const model = req.model?.trim() || DEFAULT_GEMINI_MODEL;
    // Fallback to Guided Demo Mode when no Gemini key is provided
    if (!effectiveKey) {
        const { diagnosis, draft } = runGuidedDemoCoach(req);
        const guardCheck = evaluateAntiSpoilerGuardrail(draft.reply, req.code, req.errorLog);
        const microCheck = draft.microTracePrompt
            ? evaluateAntiSpoilerGuardrail(draft.microTracePrompt, req.code, req.errorLog)
            : null;
        return {
            mode: 'guided-demo',
            modelUsed: 'socratic-demo-engine',
            diagnosis,
            reply: guardCheck.sanitizedText,
            nextStage: draft.nextStage,
            focusLines: draft.focusLines,
            microTracePrompt: microCheck ? microCheck.sanitizedText : draft.microTracePrompt,
            guardrailAudit: createAuditEntry(guardCheck, draft.reply, !guardCheck.passed),
        };
    }
    // Live Gemini Agentic Pipeline
    const ai = new GoogleGenAI({ apiKey: effectiveKey });
    // Step 1: Internal Root-Cause Diagnosis Agent
    const codeChanged = Boolean(req.previousCode && req.previousCode !== req.code);
    const diagnosis = req.existingDiagnosis && !codeChanged
        ? req.existingDiagnosis
        : await runGeminiDiagnosis(ai, model, req);
    // Step 2: Socratic Tutor Agent
    const draft = await runGeminiTutor(ai, model, req, diagnosis);
    // Step 3: Strict Zero-Spoiler Code Guardrail + Remediation Pass
    let finalReply = draft.reply;
    let remediated = false;
    const initialCheck = evaluateAntiSpoilerGuardrail(draft.reply, req.code, req.errorLog);
    if (!initialCheck.passed) {
        const rewritten = await remediateSpoilerWithGemini(ai, model, draft.reply, initialCheck.violations, req, diagnosis);
        const recheck = evaluateAntiSpoilerGuardrail(rewritten, req.code, req.errorLog);
        finalReply = recheck.passed ? rewritten : recheck.sanitizedText;
        remediated = true;
    }
    let finalMicroTrace = draft.microTracePrompt;
    if (finalMicroTrace) {
        const microCheck = evaluateAntiSpoilerGuardrail(finalMicroTrace, req.code, req.errorLog);
        if (!microCheck.passed) {
            finalMicroTrace = microCheck.sanitizedText;
        }
    }
    return {
        mode: 'gemini',
        modelUsed: model,
        diagnosis,
        reply: finalReply,
        nextStage: draft.nextStage,
        focusLines: draft.focusLines.length > 0 ? draft.focusLines : diagnosis.suspectedLines,
        microTracePrompt: finalMicroTrace,
        guardrailAudit: createAuditEntry(initialCheck, draft.reply, remediated),
    };
}
