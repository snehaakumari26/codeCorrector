import { GoogleGenAI, Type } from '@google/genai';
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
function buildFallbackTestCases(input) {
    const { language, code, expectedOutputSummary } = input;
    const trimmedExpected = expectedOutputSummary.trim() || 'Output check';
    if (language === 'python') {
        const fnMatch = code.match(/def\s+([a-zA-Z_]\w*)\s*\(/);
        if (fnMatch) {
            const fnName = fnMatch[1];
            return [
                {
                    id: 'tc-sample-1',
                    label: 'Sample Case',
                    kind: 'sample',
                    runnerCode: `${code}\nprint("TEST:", ${fnName}([1, 5, 2, 6, 8]))`,
                    expectedOutput: trimmedExpected,
                },
                {
                    id: 'tc-edge-empty',
                    label: 'Empty List Edge Case',
                    kind: 'edge',
                    runnerCode: `${code}\nprint("EDGE_EMPTY:", ${fnName}([]))`,
                    expectedOutput: 'EDGE_EMPTY: 0',
                },
                {
                    id: 'tc-edge-single',
                    label: 'Single Element Edge Case',
                    kind: 'edge',
                    runnerCode: `${code}\nprint("EDGE_SINGLE:", ${fnName}([7]))`,
                    expectedOutput: 'EDGE_SINGLE: 0',
                },
                {
                    id: 'tc-edge-dup',
                    label: 'Flat / Duplicate Edge Case',
                    kind: 'edge',
                    runnerCode: `${code}\nprint("EDGE_DUP:", ${fnName}([3, 3, 3, 3]))`,
                    expectedOutput: 'EDGE_DUP: 0',
                },
            ];
        }
    }
    if (language === 'javascript') {
        const fnMatch = code.match(/function\s+([a-zA-Z_$][\w$]*)\s*\(/);
        if (fnMatch) {
            const fnName = fnMatch[1];
            return [
                {
                    id: 'tc-sample-1',
                    label: 'Sample Case',
                    kind: 'sample',
                    runnerCode: `${code}\nconsole.log(${fnName}([10, 20, 30]));`,
                    expectedOutput: trimmedExpected,
                },
                {
                    id: 'tc-edge-empty',
                    label: 'Empty Array Edge Case',
                    kind: 'edge',
                    runnerCode: `${code}\nconsole.log("EDGE_EMPTY:", ${fnName}([]));`,
                    expectedOutput: 'EDGE_EMPTY: 0',
                },
                {
                    id: 'tc-edge-neg',
                    label: 'Negative Values Edge Case',
                    kind: 'edge',
                    runnerCode: `${code}\nconsole.log("EDGE_NEG:", ${fnName}([-5, -1, -9]));`,
                    expectedOutput: 'EDGE_NEG: 0',
                },
            ];
        }
    }
    return [
        {
            id: 'tc-sample-1',
            label: 'Primary Execution Check',
            kind: 'sample',
            runnerCode: code,
            expectedOutput: trimmedExpected,
        },
        {
            id: 'tc-edge-1',
            label: 'Boundary / Minimal Input Check',
            kind: 'edge',
            runnerCode: code,
            expectedOutput: trimmedExpected,
        },
    ];
}
export async function generateTestCasesForProblem(input) {
    const apiKey = input.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
        return { testCases: buildFallbackTestCases(input), source: 'fallback' };
    }
    try {
        const ai = new GoogleGenAI({ apiKey });
        const prompt = [
            `Language: ${input.language}`,
            `Problem statement: ${input.problemStatement}`,
            `Expected output summary: ${input.expectedOutputSummary}`,
            `Current student code:\n${input.code}`,
            `Generate 4 concise LeetCode-style test cases (1-2 "sample" cases and 2-3 "edge" cases such as empty/boundary input, single element, duplicates, or negative/tie cases).`,
            `Each test case needs: id, label, kind ("sample" or "edge"), runnerCode (complete runnable ${input.language} snippet based on the student's structure that prints clear deterministic output), and expectedOutput (exact expected stdout string). Do not write a full hidden solution comment dump.`,
        ].join('\n\n');
        const response = await ai.models.generateContent({
            model: input.model?.trim() || DEFAULT_GEMINI_MODEL,
            contents: prompt,
            config: {
                responseMimeType: 'application/json',
                responseSchema: {
                    type: Type.ARRAY,
                    items: {
                        type: Type.OBJECT,
                        properties: {
                            id: { type: Type.STRING },
                            label: { type: Type.STRING },
                            kind: { type: Type.STRING },
                            runnerCode: { type: Type.STRING },
                            expectedOutput: { type: Type.STRING },
                        },
                        required: ['id', 'label', 'kind', 'runnerCode', 'expectedOutput'],
                    },
                },
            },
        });
        const rawText = response.text?.trim();
        if (!rawText) {
            return { testCases: buildFallbackTestCases(input), source: 'fallback' };
        }
        const parsed = JSON.parse(rawText);
        if (!Array.isArray(parsed) || parsed.length === 0) {
            return { testCases: buildFallbackTestCases(input), source: 'fallback' };
        }
        const normalized = parsed
            .filter((item) => typeof item.runnerCode === 'string' && item.runnerCode.trim().length > 0)
            .slice(0, 6)
            .map((item, idx) => ({
            id: item.id?.trim() || `tc-ai-${idx + 1}`,
            label: item.label?.trim() || `Test Case ${idx + 1}`,
            kind: item.kind === 'edge' ? 'edge' : 'sample',
            runnerCode: item.runnerCode,
            expectedOutput: (item.expectedOutput ?? '').trim(),
        }));
        if (normalized.length === 0) {
            return { testCases: buildFallbackTestCases(input), source: 'fallback' };
        }
        return { testCases: normalized, source: 'ai' };
    }
    catch {
        return { testCases: buildFallbackTestCases(input), source: 'fallback' };
    }
}
