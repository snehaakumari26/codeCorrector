import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import vm from 'node:vm';
const execFileAsync = promisify(execFile);
const COMPILE_TIMEOUT_MS = 10000;
const EXECUTION_TIMEOUT_MS = 4000;
const MAX_OUTPUT_CHARS = 16000;
function truncateOutput(text) {
    if (text.length <= MAX_OUTPUT_CHARS)
        return text;
    return `${text.slice(0, MAX_OUTPUT_CHARS)}\n...[output truncated at ${MAX_OUTPUT_CHARS} characters]`;
}
function buildSafeEnv(tempDir) {
    const safe = {
        PATH: process.env.PATH ?? '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
        HOME: tempDir,
        LANG: process.env.LANG ?? 'en_US.UTF-8',
        PYTHONUNBUFFERED: '1',
    };
    if (process.env.PYTHONPATH)
        safe.PYTHONPATH = process.env.PYTHONPATH;
    if (process.env.VIRTUAL_ENV)
        safe.VIRTUAL_ENV = process.env.VIRTUAL_ENV;
    if (process.env.JAVA_HOME)
        safe.JAVA_HOME = process.env.JAVA_HOME;
    return safe;
}
function runProcess(command, args, cwd, env, timeoutMs) {
    return new Promise((resolve) => {
        const child = spawn(command, args, {
            cwd,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        let settled = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill('SIGKILL');
        }, timeoutMs);
        child.stdout.on('data', (chunk) => {
            if (stdout.length < MAX_OUTPUT_CHARS * 2) {
                stdout += chunk.toString('utf8');
            }
        });
        child.stderr.on('data', (chunk) => {
            if (stderr.length < MAX_OUTPUT_CHARS * 2) {
                stderr += chunk.toString('utf8');
            }
        });
        child.on('error', (err) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            resolve({
                exitCode: 1,
                stdout,
                stderr: `Failed to start ${command}: ${err.message}`,
                timedOut: false,
            });
        });
        child.on('close', (exitCode) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            resolve({ exitCode, stdout, stderr, timedOut });
        });
    });
}
function extractJavaTarget(code) {
    // Strip line/block comments and string literals before matching class names
    const stripped = code
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/\/\/.*$/gm, ' ')
        .replace(/"(?:\\.|[^"\\])*"/g, '""');
    const pkgMatch = stripped.match(/^\s*package\s+([a-zA-Z_][\w.]*)\s*;/m);
    const publicClassMatch = stripped.match(/\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_]\w*)/);
    const anyClassMatch = stripped.match(/\bclass\s+([A-Za-z_]\w*)/);
    return {
        packageName: pkgMatch ? pkgMatch[1] : null,
        className: publicClassMatch?.[1] ?? anyClassMatch?.[1] ?? 'Main',
    };
}
function validateHtmlAndInlineScripts(code) {
    const start = Date.now();
    const issues = [];
    // Validate inline <script> blocks for JavaScript syntax errors using Node's vm.Script
    const scriptMatches = [...code.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
    for (let i = 0; i < scriptMatches.length; i++) {
        const jsBody = scriptMatches[i][1];
        if (!jsBody.trim())
            continue;
        try {
            new vm.Script(jsBody, { filename: `inline-script-${i + 1}.js` });
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            issues.push(`JavaScript SyntaxError in <script> #${i + 1}: ${msg}`);
        }
    }
    // Validate inline <style> blocks for balanced braces
    const styleMatches = [...code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
    for (let i = 0; i < styleMatches.length; i++) {
        const cssBody = styleMatches[i][1];
        const openBraces = (cssBody.match(/\{/g) || []).length;
        const closeBraces = (cssBody.match(/\}/g) || []).length;
        if (openBraces !== closeBraces) {
            issues.push(`CSS SyntaxError in <style> #${i + 1}: mismatched braces (${openBraces} '{' vs ${closeBraces} '}').`);
        }
    }
    const durationMs = Date.now() - start;
    if (issues.length > 0) {
        return {
            success: false,
            exitCode: 1,
            stdout: '',
            stderr: issues.join('\n'),
            timedOut: false,
            compileError: true,
            durationMs,
            runtimeLabel: 'HTML5 + Browser DOM Sandbox',
        };
    }
    return {
        success: true,
        exitCode: 0,
        stdout: 'HTML validated and rendered in live preview sandbox.',
        stderr: '',
        timedOut: false,
        durationMs,
        runtimeLabel: 'HTML5 + Browser DOM Sandbox',
    };
}
function validateCssCode(code) {
    const start = Date.now();
    const issues = [];
    const lines = code.split('\n');
    const stripped = code.replace(/\/\*[\s\S]*?\*\//g, '');
    const openBraces = (stripped.match(/\{/g) || []).length;
    const closeBraces = (stripped.match(/\}/g) || []).length;
    if (openBraces !== closeBraces) {
        issues.push(`CSS SyntaxError: mismatched braces (${openBraces} '{' vs ${closeBraces} '}').`);
    }
    const LENGTH_PROPS = new Set([
        'width',
        'min-width',
        'max-width',
        'height',
        'min-height',
        'max-height',
        'padding',
        'margin',
        'font-size',
        'gap',
        'border-radius',
    ]);
    lines.forEach((rawLine, idx) => {
        const lineNum = idx + 1;
        const clean = rawLine.replace(/\/\*[\s\S]*?\*\//g, '').trim();
        if (!clean || clean.startsWith('@') || clean.endsWith('{') || clean === '}') {
            return;
        }
        const decl = clean.match(/^([a-z-]+)\s*:\s*([^;]+);?$/i);
        if (decl) {
            const prop = decl[1].toLowerCase();
            const val = decl[2].trim();
            if (LENGTH_PROPS.has(prop) && /^[1-9]\d*(?:\.\d+)?$/.test(val)) {
                issues.push(`Line ${lineNum}: "${prop}: ${val}" is missing a CSS unit (e.g., px, rem, %) and will be ignored by browsers.`);
            }
        }
    });
    // Check if a block uses `gap:` with `display: block`
    const blockMatches = stripped.matchAll(/([^{}]+)\{([^}]*)\}/g);
    for (const match of blockMatches) {
        const selector = match[1].trim();
        const body = match[2];
        if (/\bdisplay\s*:\s*block\b/i.test(body) && /\bgap\s*:/i.test(body)) {
            issues.push(`Selector "${selector}": "gap" has no effect when "display" is "block" (requires flex or grid).`);
        }
    }
    const durationMs = Date.now() - start;
    if (issues.length > 0) {
        return {
            success: false,
            exitCode: 1,
            stdout: '',
            stderr: issues.join('\n'),
            timedOut: false,
            durationMs,
            runtimeLabel: 'CSS3 Validator + Live Preview',
        };
    }
    return {
        success: true,
        exitCode: 0,
        stdout: 'CSS validated with no unit or layout errors. Rendered in live preview.',
        stderr: '',
        timedOut: false,
        durationMs,
        runtimeLabel: 'CSS3 Validator + Live Preview',
    };
}
/**
 * Compiles (when needed) and executes student code across Python, JavaScript,
 * Java, C, C++, HTML, and CSS in an isolated temporary directory with strict
 * timeouts and scrubbed API secrets.
 */
export async function executeStudentCode(language, code) {
    if (language === 'html') {
        return validateHtmlAndInlineScripts(code);
    }
    if (language === 'css') {
        return validateCssCode(code);
    }
    const start = Date.now();
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'codecorrector-'));
    const env = buildSafeEnv(tempDir);
    try {
        if (language === 'python') {
            const filename = 'solution.py';
            const filePath = path.join(tempDir, filename);
            await fs.writeFile(filePath, code, 'utf8');
            const res = await runProcess('python3', ['-u', filePath], tempDir, env, EXECUTION_TIMEOUT_MS);
            const cleanErr = res.stderr.replaceAll(filePath, filename).trimEnd();
            return {
                success: !res.timedOut && res.exitCode === 0,
                exitCode: res.exitCode,
                stdout: truncateOutput(res.stdout.trimEnd()),
                stderr: truncateOutput(res.timedOut
                    ? `${cleanErr}\nExecution timed out after ${EXECUTION_TIMEOUT_MS}ms (possible infinite loop).`.trim()
                    : cleanErr),
                timedOut: res.timedOut,
                durationMs: Date.now() - start,
                runtimeLabel: 'Python 3',
            };
        }
        if (language === 'javascript') {
            const isEsm = /^\s*(?:import\s|export\s)/m.test(code);
            const filename = isEsm ? 'solution.mjs' : 'solution.cjs';
            const filePath = path.join(tempDir, filename);
            await fs.writeFile(filePath, code, 'utf8');
            const res = await runProcess(process.execPath, [filePath], tempDir, env, EXECUTION_TIMEOUT_MS);
            const cleanErr = res.stderr.replaceAll(filePath, filename).trimEnd();
            return {
                success: !res.timedOut && res.exitCode === 0,
                exitCode: res.exitCode,
                stdout: truncateOutput(res.stdout.trimEnd()),
                stderr: truncateOutput(res.timedOut
                    ? `${cleanErr}\nExecution timed out after ${EXECUTION_TIMEOUT_MS}ms (possible infinite loop).`.trim()
                    : cleanErr),
                timedOut: res.timedOut,
                durationMs: Date.now() - start,
                runtimeLabel: 'Node.js',
            };
        }
        if (language === 'java') {
            const { packageName, className } = extractJavaTarget(code);
            const filename = `${className}.java`;
            const filePath = path.join(tempDir, filename);
            await fs.writeFile(filePath, code, 'utf8');
            const compile = await runProcess('javac', ['-encoding', 'UTF-8', '-d', tempDir, filePath], tempDir, env, COMPILE_TIMEOUT_MS);
            if (compile.timedOut || compile.exitCode !== 0) {
                const cleanErr = compile.stderr.replaceAll(filePath, filename).trimEnd();
                return {
                    success: false,
                    exitCode: compile.exitCode,
                    stdout: truncateOutput(compile.stdout.trimEnd()),
                    stderr: truncateOutput(compile.timedOut
                        ? `javac timed out after ${COMPILE_TIMEOUT_MS}ms.`
                        : cleanErr || 'Java compilation failed.'),
                    timedOut: compile.timedOut,
                    compileError: true,
                    durationMs: Date.now() - start,
                    runtimeLabel: 'OpenJDK javac/java',
                };
            }
            const fqcn = packageName ? `${packageName}.${className}` : className;
            const run = await runProcess('java', ['-cp', tempDir, fqcn], tempDir, env, EXECUTION_TIMEOUT_MS + 1500);
            return {
                success: !run.timedOut && run.exitCode === 0,
                exitCode: run.exitCode,
                stdout: truncateOutput(run.stdout.trimEnd()),
                stderr: truncateOutput(run.timedOut
                    ? `${run.stderr.trimEnd()}\nExecution timed out (possible infinite loop).`.trim()
                    : run.stderr.trimEnd()),
                timedOut: run.timedOut,
                durationMs: Date.now() - start,
                runtimeLabel: 'OpenJDK java',
            };
        }
        if (language === 'c' || language === 'cpp') {
            const isCpp = language === 'cpp';
            const compiler = isCpp ? 'g++' : 'gcc';
            const stdFlag = isCpp ? '-std=c++20' : '-std=c17';
            const filename = isCpp ? 'solution.cpp' : 'solution.c';
            const filePath = path.join(tempDir, filename);
            const outBinary = path.join(tempDir, 'solution');
            await fs.writeFile(filePath, code, 'utf8');
            const compileArgs = isCpp
                ? [stdFlag, '-O2', filePath, '-o', outBinary]
                : [stdFlag, '-O2', filePath, '-lm', '-o', outBinary];
            const compile = await runProcess(compiler, compileArgs, tempDir, env, COMPILE_TIMEOUT_MS);
            if (compile.timedOut || compile.exitCode !== 0) {
                const cleanErr = compile.stderr.replaceAll(filePath, filename).trimEnd();
                return {
                    success: false,
                    exitCode: compile.exitCode,
                    stdout: truncateOutput(compile.stdout.trimEnd()),
                    stderr: truncateOutput(compile.timedOut
                        ? `${compiler} timed out after ${COMPILE_TIMEOUT_MS}ms.`
                        : cleanErr || `${compiler} compilation failed.`),
                    timedOut: compile.timedOut,
                    compileError: true,
                    durationMs: Date.now() - start,
                    runtimeLabel: `${compiler} (${stdFlag})`,
                };
            }
            const run = await runProcess(outBinary, [], tempDir, env, EXECUTION_TIMEOUT_MS);
            return {
                success: !run.timedOut && run.exitCode === 0,
                exitCode: run.exitCode,
                stdout: truncateOutput(run.stdout.trimEnd()),
                stderr: truncateOutput(run.timedOut
                    ? `${run.stderr.trimEnd()}\nExecution timed out after ${EXECUTION_TIMEOUT_MS}ms (possible infinite loop).`.trim()
                    : run.stderr.trimEnd()),
                timedOut: run.timedOut,
                durationMs: Date.now() - start,
                runtimeLabel: `${compiler} (${stdFlag})`,
            };
        }
        return {
            success: false,
            exitCode: 1,
            stdout: '',
            stderr: `Unsupported language: ${language}`,
            timedOut: false,
            durationMs: Date.now() - start,
        };
    }
    finally {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => { });
    }
}
async function probeVersion(cmd, args) {
    try {
        const { stdout, stderr } = await execFileAsync(cmd, args, { timeout: 2500 });
        const first = (stdout || stderr).split('\n')[0]?.trim();
        return first || 'available';
    }
    catch {
        return null;
    }
}
let cachedRuntimes = null;
export async function getRuntimeCapabilities() {
    if (cachedRuntimes)
        return cachedRuntimes;
    const [pyVer, nodeVer, javaVer, gccVer, gppVer] = await Promise.all([
        probeVersion('python3', ['--version']),
        probeVersion(process.execPath, ['-v']),
        probeVersion('javac', ['-version']),
        probeVersion('gcc', ['--version']),
        probeVersion('g++', ['--version']),
    ]);
    cachedRuntimes = [
        {
            language: 'python',
            label: 'Python 3',
            available: Boolean(pyVer),
            version: pyVer ?? 'not found',
            librariesHint: 'Standard Library + installed Python packages',
        },
        {
            language: 'javascript',
            label: 'JavaScript',
            available: Boolean(nodeVer),
            version: nodeVer ? `Node ${nodeVer}` : 'not found',
            librariesHint: 'ESM & CommonJS (fs, path, crypto, fetch, URL)',
        },
        {
            language: 'java',
            label: 'Java',
            available: Boolean(javaVer),
            version: javaVer ?? 'not found',
            librariesHint: 'JDK Standard API (java.util.*, java.io.*, java.math.*, Streams)',
        },
        {
            language: 'c',
            label: 'C',
            available: Boolean(gccVer),
            version: gccVer ?? 'not found',
            librariesHint: 'C17 + libc + math library (-lm)',
        },
        {
            language: 'cpp',
            label: 'C++',
            available: Boolean(gppVer),
            version: gppVer ?? 'not found',
            librariesHint: 'C++20 + STL (vector, map, algorithm, iostream, cmath)',
        },
        {
            language: 'html',
            label: 'HTML + JS',
            available: true,
            version: 'HTML5 Sandbox',
            librariesHint: 'Browser DOM, CSS, Canvas & inline JS console capture',
        },
        {
            language: 'css',
            label: 'CSS',
            available: true,
            version: 'CSS3 Preview',
            librariesHint: 'Flexbox, Grid, Custom Properties & live DOM preview',
        },
    ];
    return cachedRuntimes;
}
