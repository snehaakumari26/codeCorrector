import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOOC_PRESETS } from '../shared/presets.js';
import type { CoachSessionRequest, SupportedLanguage } from '../shared/types.js';
import { runCoachTurn } from './coachAgent.js';
import { generateTestCasesForProblem } from './testCaseGenerator.js';
import { executeStudentCode, getRuntimeCapabilities } from './codeRunner.js';

const VALID_LANGUAGES = new Set<SupportedLanguage>([
  'python',
  'javascript',
  'java',
  'c',
  'cpp',
  'html',
  'css',
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => {
  const hasServerGeminiKey = Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()
  );
  res.json({
    ok: true,
    hasServerGeminiKey,
    defaultModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  });
});

app.get('/api/presets', (_req, res) => {
  res.json({ presets: MOOC_PRESETS });
});

app.get('/api/runtimes', async (_req, res) => {
  const runtimes = await getRuntimeCapabilities();
  res.json({ runtimes });
});

app.post('/api/run', async (req, res) => {
  const { language, code } = req.body as {
    language?: SupportedLanguage;
    code?: string;
  };

  if (!language || !VALID_LANGUAGES.has(language)) {
    res.status(400).json({
      error: 'Unsupported language. Use python, javascript, java, c, cpp, html, or css.',
    });
    return;
  }
  if (typeof code !== 'string' || !code.trim()) {
    res.status(400).json({ error: 'Code cannot be empty.' });
    return;
  }

  try {
    const result = await executeStudentCode(language, code);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Execution error';
    res.status(500).json({ error: message });
  }
});


app.post('/api/testcases', async (req, res) => {
  const { language, problemStatement, expectedOutputSummary, code, apiKey, model } = req.body as {
    language?: SupportedLanguage;
    problemStatement?: string;
    expectedOutputSummary?: string;
    code?: string;
    apiKey?: string;
    model?: string;
  };

  if (!language || !VALID_LANGUAGES.has(language)) {
    res.status(400).json({ error: 'Unsupported language.' });
    return;
  }
  if (typeof code !== 'string' || !code.trim()) {
    res.status(400).json({ error: 'Code cannot be empty.' });
    return;
  }

  try {
    const generated = await generateTestCasesForProblem({
      language,
      problemStatement: problemStatement || '',
      expectedOutputSummary: expectedOutputSummary || '',
      code,
      apiKey,
      model,
    });
    res.json(generated);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate test cases';
    res.status(500).json({ error: message });
  }
});

app.post('/api/coach', async (req, res) => {
  const body = req.body as CoachSessionRequest;

  if (!body || typeof body.code !== 'string' || !body.code.trim()) {
    res.status(400).json({ error: 'Student source code is required.' });
    return;
  }
  if (!body.language || !VALID_LANGUAGES.has(body.language)) {
    res.status(400).json({
      error: 'Language must be python, javascript, java, c, cpp, html, or css.',
    });
    return;
  }

  try {
    const result = await runCoachTurn(body);
    res.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to generate coaching response.';
    res.status(500).json({ error: message });
  }
});

// Serve built client in production
const clientDist = path.resolve(__dirname, '../client');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`codeCorrector server listening on http://localhost:${PORT}`);
});
