# SocraticBridge — Gemini-Powered Agentic MOOC Coding Coach

**SocraticBridge** is an agentic coding coach designed to combat copy-paste dependency in Massive Open Online Courses (MOOCs). Instead of acting as an answer machine, it diagnoses the student's root logical bug internally and guides the learner through Socratic questioning, state-tracing exercises, and progressive hints—while remaining **strictly forbidden** from editing the student's code or writing corrected syntax.

## How It Works (Multi-Stage Agentic Pipeline)

1. **Diagnostic Engine (`server/coachAgent.ts`)**: Uses Gemini structured JSON output (`@google/genai` with `responseSchema`) to analyze the student's source code, problem brief, and error log into a hidden internal diagnosis (`bugCategory`, `rootCauseSummary`, `suspectedLines`, `executionMismatch`, `conceptGap`, and a 4-stage Socratic plan).
2. **Socratic Tutor Agent (`server/coachAgent.ts`)**: Crafts concise, adaptive guidance across 4 mastery stages (`Observe Symptom` -> `Trace State` -> `Spot Invariant` -> `Self-Fix`) plus a 3-level progressive Hint Ladder.
3. **Zero-Spoiler Anti-Cheat Guardrail (`server/guardrail.ts`)**: Deterministic + AI-remediated validator that scans every coach draft before delivery and blocks fenced code blocks, diff patches, explicit token-replacement directives, or novel corrected syntax not already present in the student's code/error log.
4. **Student-Only Code Sandbox (`server/codeRunner.ts`)**: Runs student-authored edits in isolated Python 3 / Node.js temporary sandboxes with strict timeouts and scrubbed environment variables so learners verify their own hypotheses.

## Running Locally

```bash
npm install
# Optional: copy .env.example to .env and add GEMINI_API_KEY
# (Or paste your Gemini API key directly in the app's header modal)
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API server: `http://localhost:3001`
- Run unit tests: `npm test`
- Build for production: `npm run build && npm start`
