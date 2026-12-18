import { spawn, execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { detectLanguageMismatch } from '../src/lib/languageDetect.ts';
import type { CompilerDiagnostic, ExecutionResult, SupportedLanguage, TestCaseItem, TestRunResult } from '../src/types.ts';

const ALLOWED_LANGUAGES = new Set<SupportedLanguage>(['c', 'cpp', 'python', 'java', 'javascript']);
const COMPILE_TIMEOUT_MS = 12000;
const RUN_TIMEOUT_MS = 6000;
const RUN_CPU_LIMIT_SEC = 6;
const MAX_FSIZE_BYTES = 10 * 1024 * 1024; // 10 MB max file creation inside isolated sandbox dir
const MAX_AS_BYTES = 512 * 1024 * 1024; // 512 MB virtual memory limit for C/C++/Python
const MAX_OUTPUT_BYTES = 256 * 1024; // 256 KB stdout/stderr cap
const MAX_CODE_BYTES = 256 * 1024; // 256 KB source code cap
const MAX_STDIN_BYTES = 512 * 1024; // 512 KB stdin cap (supports large arrays & multiline inputs)
const WANDBOX_API_URL = 'https://wandbox.org/api/compile.json';
const WANDBOX_JAVA_COMPILERS = ['openjdk-jdk-22+36', 'openjdk-jdk-21+35'] as const;

interface ToolInfo {
  available: boolean;
  version: string;
}

function probeTool(cmd: string, args: string[]): ToolInfo {
  try {
    const out = execFileSync(cmd, args, {
      timeout: 2000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const firstLine = out.split(/\r?\n/)[0] || cmd;
    return { available: true, version: firstLine };
  } catch (err: unknown) {
    const e = err as { stderr?: string; stdout?: string };
    const text = (e.stderr || e.stdout || '').trim();
    if (text && !text.includes('ENOENT')) {
      return { available: true, version: text.split(/\r?\n/)[0] };
    }
    return { available: false, version: 'Not installed' };
  }
}

const localJavaProbe = probeTool('javac', ['-version']);
const hasPrlimit = probeTool('prlimit', ['--version']).available;

export const runtimeCapabilities: Record<SupportedLanguage, ToolInfo> = {
  c: probeTool('gcc', ['--version']),
  cpp: probeTool('g++', ['--version']),
  python: probeTool('python3', ['--version']),
  javascript: probeTool('node', ['--version']),
  java: localJavaProbe.available
    ? localJavaProbe
    : { available: true, version: 'OpenJDK 22 (Sandbox Compiler)' },
};

function sanitizeEnv(workDir: string): NodeJS.ProcessEnv {
  return {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: workDir,
    TMPDIR: workDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONUNBUFFERED: '1',
  };
}

interface SpawnOutcome {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  timedOut: boolean;
  durationMs: number;
  memoryKb: number | null;
}

interface ProcessLimits {
  applyAddressSpaceLimit?: boolean;
  applyRunLimits?: boolean;
}

function describeSignal(signal: NodeJS.Signals | null): string {
  switch (signal) {
    case 'SIGSEGV':
      return 'Runtime error: Segmentation fault (SIGSEGV — invalid memory access or stack overflow).';
    case 'SIGFPE':
      return 'Runtime error: Arithmetic exception (SIGFPE — division or modulo by zero).';
    case 'SIGABRT':
      return 'Runtime error: Program aborted (SIGABRT — assertion failed or memory corruption).';
    case 'SIGXCPU':
      return `Execution terminated: CPU time limit (${RUN_CPU_LIMIT_SEC}s) exceeded.`;
    case 'SIGXFSZ':
      return 'Execution terminated: File size limit (10 MB) exceeded.';
    case 'SIGKILL':
      return 'Execution terminated: Memory or resource limit exceeded (killed by OS).';
    case 'SIGBUS':
      return 'Runtime error: Bus error (SIGBUS — misaligned or invalid memory access).';
    default:
      return signal ? `Process terminated by signal ${signal}.` : '';
  }
}

function runIsolatedProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs: number; limits?: ProcessLimits }
): Promise<SpawnOutcome> {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    let stdout = '';
    let stderr = '';
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;

    let spawnCmd = command;
    let spawnArgs = args;

    // Enforce OS-level CPU, file-size, and memory limits via prlimit (shell: false)
    if (hasPrlimit && options.limits?.applyRunLimits) {
      const limitArgs = [
        `--cpu=${RUN_CPU_LIMIT_SEC}`,
        `--fsize=${MAX_FSIZE_BYTES}`,
      ];
      if (options.limits.applyAddressSpaceLimit) {
        limitArgs.push(`--as=${MAX_AS_BYTES}`);
      }
      spawnCmd = 'prlimit';
      spawnArgs = [...limitArgs, '--', command, ...args];
    }

    const child = spawn(spawnCmd, spawnArgs, {
      cwd: options.cwd,
      env: sanitizeEnv(options.cwd),
      shell: false,
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const killProcessGroup = () => {
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
          return;
        } catch {
          // Fall back to direct child kill if process group already exited
        }
      }
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore already-dead process
      }
    };

    let peakMemoryKb: number | null = null;
    const sampleMemory = () => {
      if (!child.pid) return;
      try {
        const statusText = fs.readFileSync(`/proc/${child.pid}/status`, 'utf8');
        const match = statusText.match(/Vm(?:HWM|RSS):\s+(\d+)\s+kB/);
        if (match) {
          const kb = Number(match[1]);
          if (Number.isFinite(kb) && kb > 0) {
            peakMemoryKb = peakMemoryKb === null ? kb : Math.max(peakMemoryKb, kb);
          }
        }
      } catch {
        // Process may not have /proc readable or already exited
      }
    };

    const memTimer = options.limits?.applyRunLimits ? setInterval(sampleMemory, 35) : null;

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup();
    }, options.timeoutMs);

    // Prevent unhandled EPIPE if the program exits before consuming large stdin
    child.stdin.on('error', () => {});

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
        if (stdout.length > MAX_OUTPUT_BYTES) {
          stdout = stdout.slice(0, MAX_OUTPUT_BYTES);
          stdoutTruncated = true;
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
        if (stderr.length > MAX_OUTPUT_BYTES) {
          stderr = stderr.slice(0, MAX_OUTPUT_BYTES);
          stderrTruncated = true;
        }
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (memTimer) clearInterval(memTimer);
      const durationMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - start) / 1e6));
      resolve({
        stdout,
        stderr: stderr ? `${stderr}\n${err.message}` : err.message,
        exitCode: 1,
        signal: null,
        timedOut,
        durationMs,
        memoryKb: peakMemoryKb,
      });
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (memTimer) clearInterval(memTimer);
      const durationMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - start) / 1e6));
      if (stdoutTruncated) stdout += '\n... [output truncated at 256 KB]';
      if (stderrTruncated) stderr += '\n... [stderr truncated at 256 KB]';
      if (timedOut) {
        stderr =
          (stderr ? stderr + '\n' : '') +
          `Execution terminated: exceeded ${options.timeoutMs / 1000}s time limit (possible infinite loop).`;
      } else if (signal) {
        const sigNote = describeSignal(signal);
        if (sigNote) stderr = (stderr ? stderr + '\n' : '') + sigNote;
      }
      resolve({
        stdout,
        stderr,
        exitCode: code,
        signal,
        timedOut,
        durationMs,
        memoryKb: peakMemoryKb,
      });
    });

    if (options.stdin !== undefined && options.stdin.length > 0) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
    if (options.limits?.applyRunLimits) sampleMemory();
  });
}

export function parseDiagnostics(language: SupportedLanguage, stderr: string): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  if (!stderr) return diagnostics;
  const lines = stderr.split(/\r?\n/);

  for (const raw of lines) {
    if (language === 'c' || language === 'cpp') {
      const m = raw.match(/(?:main\.(?:c|cpp)):(\d+):(\d+):\s*(error|warning|fatal error):\s*(.+)/);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: Number(m[2]),
          severity: m[3].includes('warning') ? 'warning' : 'error',
          message: m[4].trim(),
        });
      }
    } else if (language === 'python') {
      const m = raw.match(/File ".*main\.py", line (\d+)/);
      if (m) {
        const errLine =
          [...lines].reverse().find((l) => l.trim().length > 0 && !l.trim().startsWith('^'))?.trim() ||
          'Python error';
        diagnostics.push({
          line: Number(m[1]),
          column: null,
          severity: 'error',
          message: errLine,
        });
      }
    } else if (language === 'javascript') {
      const m = raw.match(/main\.js:(\d+)(?::(\d+))?/);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: m[2] ? Number(m[2]) : null,
          severity: 'error',
          message: lines.find((l) => /Error:/.test(l))?.trim() || 'JavaScript error',
        });
      }
    } else if (language === 'java') {
      const m = raw.match(/[A-Za-z_][A-Za-z0-9_]*\.java:(\d+):\s*(error|warning):\s*(.+)/);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: null,
          severity: m[2] === 'warning' ? 'warning' : 'error',
          message: m[3].trim(),
        });
      }
    }
  }

  // Deduplicate by line + message
  const seen = new Set<string>();
  return diagnostics.filter((d) => {
    const key = `${d.line}:${d.severity}:${d.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function createSandboxDir(): string {
  const baseTmp = path.resolve(os.tmpdir());
  const dirName = `codeloop-sandbox-${crypto.randomUUID()}`;
  const fullPath = path.resolve(baseTmp, dirName);
  if (!fullPath.startsWith(baseTmp + path.sep)) {
    throw new Error('Invalid sandbox directory path');
  }
  fs.mkdirSync(fullPath, { recursive: true, mode: 0o700 });
  return fullPath;
}

function stripJavaCommentsAndStrings(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\r\n]/g, ' '))
    .replace(/\/\/[^\r\n]*/g, '')
    .replace(/"(?:\\.|[^"\\\r\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\r\n])*'/g, "''");
}

function stripNonMainPublicClassModifier(code: string): string {
  return code.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|\bpublic\s+((?:final\s+|abstract\s+)?class\s+(?!Main\b)[A-Za-z_][A-Za-z0-9_]*)/g,
    (match, decl?: string) => (decl ? decl : match)
  );
}

/**
 * Extracts a safe Java class name for compilation so user code declaring
 * `public class Solution`, helper classes before `class Solution`, or comments
 * mentioning `class Main` compiles and executes cleanly.
 */
function extractJavaClassName(code: string): string {
  const scan = stripJavaCommentsAndStrings(code);
  const classMatches = [...scan.matchAll(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)\b/g)];
  const mainMatch = scan.match(/\bstatic\s+void\s+main\s*\(/);

  if (classMatches.length > 0 && mainMatch && mainMatch.index !== undefined) {
    for (const cm of classMatches) {
      if ((cm.index ?? 0) < mainMatch.index) {
        const openBraceIdx = scan.indexOf('{', cm.index ?? 0);
        if (openBraceIdx !== -1 && openBraceIdx < mainMatch.index) {
          let depth = 0;
          let closedBeforeMain = false;
          for (let i = openBraceIdx; i < mainMatch.index; i++) {
            if (scan[i] === '{') depth++;
            else if (scan[i] === '}') {
              depth--;
              if (depth === 0) {
                closedBeforeMain = true;
                break;
              }
            }
          }
          if (!closedBeforeMain && /^[A-Za-z_][A-Za-z0-9_]*$/.test(cm[1])) {
            return cm[1];
          }
        }
      }
    }
  }

  const pubMatch = scan.match(/\bpublic\s+(?:final\s+|abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  if (pubMatch && /^[A-Za-z_][A-Za-z0-9_]*$/.test(pubMatch[1])) {
    return pubMatch[1];
  }
  const anyClassMatch = scan.match(/\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/);
  if (anyClassMatch && /^[A-Za-z_][A-Za-z0-9_]*$/.test(anyClassMatch[1])) {
    return anyClassMatch[1];
  }
  return 'Main';
}

interface WandboxResult {
  status?: string;
  signal?: string | null;
  compiler_output?: string;
  compiler_error?: string;
  program_output?: string;
  program_error?: string;
}

interface Judge0Result {
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  message?: string | null;
  time?: string | null;
  memory?: number | null;
  status?: { id: number; description?: string };
}

function prepareJavaCodeForMainFile(code: string): string {
  const scan = stripJavaCommentsAndStrings(code);
  const stripped = stripNonMainPublicClassModifier(code);
  if (/\bclass\s+Main\b/.test(scan)) {
    return stripped;
  }
  const entryClass = extractJavaClassName(code);
  if (entryClass !== 'Main' && /\bstatic\s+void\s+main\s*\(/.test(scan)) {
    return `${stripped}\n\nclass Main {\n  public static void main(String[] args) throws Exception {\n    ${entryClass}.main(args);\n  }\n}\n`;
  }
  return stripped;
}

/**
 * Runs real OpenJDK compilation & execution via Judge0 CE (primary) and
 * Wandbox (secondary fallback) when OpenJDK is not locally installed.
 */
async function executeJavaViaSandbox(
  code: string,
  stdin: string,
  compileOnly: boolean
): Promise<ExecutionResult> {
  const started = Date.now();
  let lastError = 'Java sandbox compiler is temporarily unreachable.';

  // 1. Primary: Judge0 CE (OpenJDK 17, async submit + short-poll avoids wait=true proxy timeouts)
  const judge0Code = prepareJavaCodeForMainFile(code);
  for (const languageId of [91, 62] as const) {
    try {
      const submitCtrl = new AbortController();
      const submitTimer = setTimeout(() => submitCtrl.abort(), 10000);
      let submitRes: Response;
      try {
        submitRes = await fetch('https://ce.judge0.com/submissions/?base64_encoded=true', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'CodeLoop-Compiler/1.0',
          },
          signal: submitCtrl.signal,
          body: JSON.stringify({
            source_code: Buffer.from(judge0Code, 'utf8').toString('base64'),
            language_id: languageId,
            stdin: compileOnly ? '' : Buffer.from(stdin, 'utf8').toString('base64'),
          }),
        });
      } finally {
        clearTimeout(submitTimer);
      }

      if (!submitRes.ok) {
        lastError = `Java sandbox returned HTTP ${submitRes.status}`;
        continue;
      }

      const subJson = (await submitRes.json()) as { token?: string };
      if (!subJson.token) {
        lastError = 'Java sandbox did not return a submission token.';
        continue;
      }

      let data: Judge0Result | null = null;
      const pollDeadline = Date.now() + 25000;
      while (Date.now() < pollDeadline) {
        await new Promise((r) => setTimeout(r, 400));
        const pollCtrl = new AbortController();
        const pollTimer = setTimeout(() => pollCtrl.abort(), 8000);
        try {
          const pollRes = await fetch(
            `https://ce.judge0.com/submissions/${encodeURIComponent(subJson.token)}?base64_encoded=true`,
            {
              headers: { Accept: 'application/json', 'User-Agent': 'CodeLoop-Compiler/1.0' },
              signal: pollCtrl.signal,
            }
          );
          if (!pollRes.ok) continue;
          const polled = (await pollRes.json()) as Judge0Result;
          const sid = polled.status?.id ?? 0;
          if (sid > 2) {
            data = polled;
            break;
          }
        } finally {
          clearTimeout(pollTimer);
        }
      }

      if (!data) {
        lastError = 'Java sandbox polling timed out.';
        continue;
      }

      const statusId = data.status?.id ?? 0;
      const elapsed = Math.max(1, Date.now() - started);
      const dec = (val?: string | null) => (val ? Buffer.from(val, 'base64').toString('utf8') : '');
      const compileOut = dec(data.compile_output).trim();
      const stdout = dec(data.stdout).slice(0, MAX_OUTPUT_BYTES);
      const stderr = dec(data.stderr).trim().slice(0, MAX_OUTPUT_BYTES);
      const sysMsg = (data.message || '').trim();
      const runtimeLabel = languageId === 91 ? 'OpenJDK 17 (Sandbox Compiler)' : 'OpenJDK 13 (Sandbox Compiler)';

      if (statusId === 6) {
        return {
          success: false,
          stage: 'compile',
          stdout: '',
          stderr: compileOut || 'Java compilation failed.',
          exitCode: 1,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: elapsed,
          memoryKb: null,
          diagnostics: parseDiagnostics('java', compileOut),
          runtimeVersion: runtimeLabel,
        };
      }

      if (compileOnly) {
        return {
          success: true,
          stage: 'compile',
          stdout: 'Java compilation succeeded with zero errors.',
          stderr: compileOut,
          exitCode: 0,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: elapsed,
          memoryKb: null,
          diagnostics: parseDiagnostics('java', compileOut),
          runtimeVersion: runtimeLabel,
        };
      }

      const timedOut = statusId === 5;
      const combinedErr = [
        stderr,
        timedOut ? 'Execution terminated: Java sandbox time limit exceeded (possible infinite loop).' : '',
        !stderr && !timedOut && statusId !== 3 ? sysMsg || data.status?.description || '' : '',
      ]
        .filter(Boolean)
        .join('\n');

      const execMs = data.time ? Math.max(1, Math.round(Number(data.time) * 1000)) : elapsed;
      const memoryKb = typeof data.memory === 'number' && data.memory > 0 ? Math.round(data.memory) : null;

      return {
        success: statusId === 3,
        stage: 'runtime',
        stdout,
        stderr: combinedErr || compileOut,
        exitCode: statusId === 3 ? 0 : timedOut ? 124 : 1,
        timedOut,
        executionTimeMs: execMs,
        compileTimeMs: 0,
        memoryKb,
        diagnostics: parseDiagnostics('java', combinedErr || compileOut),
        runtimeVersion: runtimeLabel,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  // 2. Fallback: Wandbox OpenJDK compilers
  const preparedCode = judge0Code;
  for (const compiler of WANDBOX_JAVA_COMPILERS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(WANDBOX_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CodeLoop-Compiler/1.0',
        },
        signal: controller.signal,
        body: JSON.stringify({
          compiler,
          code: preparedCode,
          stdin: compileOnly ? '' : stdin,
        }),
      });
      clearTimeout(timer);

      if (!res.ok) {
        lastError = `Java sandbox returned HTTP ${res.status}`;
        continue;
      }

      const data = (await res.json()) as WandboxResult;
      const elapsed = Math.max(1, Date.now() - started);
      const compilerErr = (data.compiler_error || '').trim();
      const programOut = (data.program_output || '').slice(0, MAX_OUTPUT_BYTES);
      const programErr = (data.program_error || '').trim().slice(0, MAX_OUTPUT_BYTES);
      const exitCode = data.status !== undefined && data.status !== null ? Number(data.status) : 0;

      if (exitCode === 126 || /OCI runtime error|Resource temporarily unavailable/i.test(compilerErr)) {
        lastError = compilerErr || 'Sandbox runtime temporarily busy';
        continue;
      }

      const hasCompileFailure =
        compilerErr.length > 0 &&
        (/\berror:/i.test(compilerErr) || (exitCode !== 0 && !programOut && !programErr));

      if (hasCompileFailure) {
        return {
          success: false,
          stage: 'compile',
          stdout: data.compiler_output || '',
          stderr: compilerErr,
          exitCode: exitCode || 1,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: elapsed,
          memoryKb: null,
          diagnostics: parseDiagnostics('java', compilerErr),
          runtimeVersion: `OpenJDK (${compiler})`,
        };
      }

      if (compileOnly) {
        return {
          success: true,
          stage: 'compile',
          stdout: 'Java compilation succeeded with zero errors.',
          stderr: compilerErr,
          exitCode: 0,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: elapsed,
          memoryKb: null,
          diagnostics: parseDiagnostics('java', compilerErr),
          runtimeVersion: `OpenJDK (${compiler})`,
        };
      }

      const combinedErr = [programErr, data.signal ? `Terminated by signal: ${data.signal}` : '']
        .filter(Boolean)
        .join('\n');

      return {
        success: exitCode === 0 && !data.signal,
        stage: 'runtime',
        stdout: programOut,
        stderr: combinedErr || compilerErr,
        exitCode: Number.isNaN(exitCode) ? 0 : exitCode,
        timedOut: false,
        executionTimeMs: elapsed,
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: parseDiagnostics('java', combinedErr || compilerErr),
        runtimeVersion: `OpenJDK (${compiler})`,
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    success: false,
    stage: 'unavailable',
    stdout: '',
    stderr: `OpenJDK is not installed locally and sandbox fallback failed (${lastError}).`,
    exitCode: null,
    timedOut: false,
    executionTimeMs: 0,
    compileTimeMs: 0,
    memoryKb: null,
    diagnostics: [],
    runtimeVersion: runtimeCapabilities.java.version,
  };
}

export async function executeCode(params: {
  language: SupportedLanguage;
  code: string;
  stdin?: string;
  compileOnly?: boolean;
}): Promise<ExecutionResult> {
  const { language, code, stdin = '', compileOnly = false } = params;

  if (!ALLOWED_LANGUAGES.has(language)) {
    throw new Error(`Unsupported language: ${language}`);
  }
  if (typeof code !== 'string' || Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    throw new Error('Code exceeds maximum allowed size (256 KB).');
  }
  if (typeof stdin !== 'string' || Buffer.byteLength(stdin, 'utf8') > MAX_STDIN_BYTES) {
    throw new Error('Standard input exceeds maximum allowed size (512 KB).');
  }

  // Instant language-mismatch guard before invoking compiler/runtime
  const mismatch = detectLanguageMismatch(language, code);
  if (mismatch) {
    return {
      success: false,
      stage: 'mismatch',
      detectedLanguage: mismatch.detected,
      stdout: '',
      stderr: `${mismatch.message} Switch the language selector to ${mismatch.detectedLabel} and run again.`,
      exitCode: 1,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [
        {
          line: 1,
          column: null,
          severity: 'error',
          message: mismatch.message,
        },
      ],
      runtimeVersion: runtimeCapabilities[language].version,
    };
  }

  // Real Java execution via OpenJDK sandbox when local javac is not installed
  if (language === 'java' && !localJavaProbe.available) {
    return executeJavaViaSandbox(code, stdin, compileOnly);
  }

  const cap = runtimeCapabilities[language];
  if (!cap.available) {
    return {
      success: false,
      stage: 'unavailable',
      stdout: '',
      stderr: `${language} runtime is not available on this server.`,
      exitCode: null,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [],
      runtimeVersion: cap.version,
    };
  }

  const sandboxDir = createSandboxDir();

  try {
    if (language === 'c' || language === 'cpp') {
      const sourceFile = path.join(sandboxDir, language === 'c' ? 'main.c' : 'main.cpp');
      const binaryFile = path.join(sandboxDir, 'program');
      fs.writeFileSync(sourceFile, code, 'utf8');

      // -O1 compiles quickly while making complex algorithms (DP, graphs, sorting) run fast
      const compilerCmd = language === 'c' ? 'gcc' : 'g++';
      const compilerArgs =
        language === 'c'
          ? ['-std=c17', '-O1', '-Wall', sourceFile, '-o', binaryFile, '-lm']
          : ['-std=c++17', '-O1', '-Wall', sourceFile, '-o', binaryFile];

      const compileRes = await runIsolatedProcess(compilerCmd, compilerArgs, {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });

      const cleanCompileStderr = compileRes.stderr.replaceAll(sandboxDir + '/', '');
      const diagnostics = parseDiagnostics(language, cleanCompileStderr);

      if (compileRes.exitCode !== 0 || compileRes.timedOut) {
        return {
          success: false,
          stage: 'compile',
          stdout: compileRes.stdout,
          stderr: cleanCompileStderr || 'Compilation failed.',
          exitCode: compileRes.exitCode,
          timedOut: compileRes.timedOut,
          executionTimeMs: 0,
          compileTimeMs: compileRes.durationMs,
          memoryKb: null,
          diagnostics,
          runtimeVersion: cap.version,
        };
      }

      if (compileOnly) {
        return {
          success: true,
          stage: 'compile',
          stdout: 'Compilation succeeded with zero errors.',
          stderr: cleanCompileStderr,
          exitCode: 0,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: compileRes.durationMs,
          memoryKb: null,
          diagnostics,
          runtimeVersion: cap.version,
        };
      }

      const runRes = await runIsolatedProcess(binaryFile, [], {
        cwd: sandboxDir,
        stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        limits: { applyRunLimits: true, applyAddressSpaceLimit: true },
      });

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut && !runRes.signal,
        stage: 'runtime',
        stdout: runRes.stdout,
        stderr: runRes.stderr.replaceAll(sandboxDir + '/', ''),
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut,
        executionTimeMs: runRes.durationMs,
        compileTimeMs: compileRes.durationMs,
        memoryKb: runRes.memoryKb,
        diagnostics,
        runtimeVersion: cap.version,
      };
    }

    if (language === 'python') {
      const sourceFile = path.join(sandboxDir, 'main.py');
      fs.writeFileSync(sourceFile, code, 'utf8');

      if (compileOnly) {
        const checkRes = await runIsolatedProcess('python3', ['-I', '-m', 'py_compile', sourceFile], {
          cwd: sandboxDir,
          timeoutMs: COMPILE_TIMEOUT_MS,
        });
        const cleanCheckStderr = checkRes.stderr.replaceAll(sandboxDir + '/', '');
        if (checkRes.exitCode !== 0 || checkRes.timedOut) {
          return {
            success: false,
            stage: 'compile',
            stdout: checkRes.stdout,
            stderr: cleanCheckStderr || 'Python syntax error.',
            exitCode: checkRes.exitCode,
            timedOut: checkRes.timedOut,
            executionTimeMs: 0,
            compileTimeMs: checkRes.durationMs,
            memoryKb: null,
            diagnostics: parseDiagnostics('python', cleanCheckStderr),
            runtimeVersion: cap.version,
          };
        }
        return {
          success: true,
          stage: 'compile',
          stdout: 'Python syntax verification passed with zero errors.',
          stderr: '',
          exitCode: 0,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: checkRes.durationMs,
          memoryKb: null,
          diagnostics: [],
          runtimeVersion: cap.version,
        };
      }

      const runRes = await runIsolatedProcess('python3', ['-I', sourceFile], {
        cwd: sandboxDir,
        stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        limits: { applyRunLimits: true, applyAddressSpaceLimit: true },
      });
      const cleanRunStderr = runRes.stderr.replaceAll(sandboxDir + '/', '');
      const isSyntaxErr = /SyntaxError:|IndentationError:|TabError:/.test(cleanRunStderr);

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut && !runRes.signal,
        stage: isSyntaxErr ? 'compile' : 'runtime',
        stdout: runRes.stdout,
        stderr: cleanRunStderr,
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut,
        executionTimeMs: runRes.durationMs,
        compileTimeMs: 0,
        memoryKb: runRes.memoryKb,
        diagnostics: parseDiagnostics('python', cleanRunStderr),
        runtimeVersion: cap.version,
      };
    }

    if (language === 'javascript') {
      const sourceFile = path.join(sandboxDir, 'main.js');
      fs.writeFileSync(sourceFile, code, 'utf8');

      if (compileOnly) {
        const checkRes = await runIsolatedProcess('node', ['--check', sourceFile], {
          cwd: sandboxDir,
          timeoutMs: COMPILE_TIMEOUT_MS,
        });
        const cleanCheckStderr = checkRes.stderr.replaceAll(sandboxDir + '/', '');
        if (checkRes.exitCode !== 0 || checkRes.timedOut) {
          return {
            success: false,
            stage: 'compile',
            stdout: '',
            stderr: cleanCheckStderr || 'JavaScript syntax error.',
            exitCode: checkRes.exitCode,
            timedOut: checkRes.timedOut,
            executionTimeMs: 0,
            compileTimeMs: checkRes.durationMs,
            memoryKb: null,
            diagnostics: parseDiagnostics('javascript', cleanCheckStderr),
            runtimeVersion: cap.version,
          };
        }
        return {
          success: true,
          stage: 'compile',
          stdout: 'JavaScript syntax check passed with zero errors.',
          stderr: '',
          exitCode: 0,
          timedOut: false,
          executionTimeMs: 0,
          compileTimeMs: checkRes.durationMs,
          memoryKb: null,
          diagnostics: [],
          runtimeVersion: cap.version,
        };
      }

      const runRes = await runIsolatedProcess(
        'node',
        ['--max-old-space-size=256', '--disallow-code-generation-from-strings', sourceFile],
        {
          cwd: sandboxDir,
          stdin,
          timeoutMs: RUN_TIMEOUT_MS,
          limits: { applyRunLimits: true, applyAddressSpaceLimit: false },
        }
      );
      const rawRunStderr = runRes.stderr.replaceAll(sandboxDir + '/', '');
      const cleanRunStderr = /ReferenceError:\s*prompt is not defined/.test(rawRunStderr)
        ? `${rawRunStderr.trim()}\n\nNote: CodeLoop runs JavaScript on Node.js where browser prompt() is not built-in. Read from Custom Input (stdin) using require('readline'), process.stdin, or fs.readFileSync(0, 'utf8').`
        : rawRunStderr;
      const isSyntaxErr = /SyntaxError:/.test(cleanRunStderr);

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut && !runRes.signal,
        stage: isSyntaxErr ? 'compile' : 'runtime',
        stdout: runRes.stdout,
        stderr: cleanRunStderr,
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut,
        executionTimeMs: runRes.durationMs,
        compileTimeMs: 0,
        memoryKb: runRes.memoryKb,
        diagnostics: parseDiagnostics('javascript', cleanRunStderr),
        runtimeVersion: cap.version,
      };
    }

    // Local OpenJDK (when javac/java is installed on host)
    const javaClassName = extractJavaClassName(code);
    const sourceFile = path.resolve(sandboxDir, `${javaClassName}.java`);
    if (!sourceFile.startsWith(sandboxDir + path.sep)) {
      throw new Error('Invalid Java class name.');
    }
    fs.writeFileSync(sourceFile, code, 'utf8');

    const compileRes = await runIsolatedProcess('javac', [sourceFile], {
      cwd: sandboxDir,
      timeoutMs: COMPILE_TIMEOUT_MS,
    });
    const cleanCompileStderr = compileRes.stderr.replaceAll(sandboxDir + '/', '');
    const diagnostics = parseDiagnostics('java', cleanCompileStderr);

    if (compileRes.exitCode !== 0 || compileRes.timedOut) {
      return {
        success: false,
        stage: 'compile',
        stdout: compileRes.stdout,
        stderr: cleanCompileStderr || 'Java compilation failed.',
        exitCode: compileRes.exitCode,
        timedOut: compileRes.timedOut,
        executionTimeMs: 0,
        compileTimeMs: compileRes.durationMs,
        memoryKb: null,
        diagnostics,
        runtimeVersion: cap.version,
      };
    }

    if (compileOnly) {
      return {
        success: true,
        stage: 'compile',
        stdout: 'Java compilation succeeded with zero errors.',
        stderr: cleanCompileStderr,
        exitCode: 0,
        timedOut: false,
        executionTimeMs: 0,
        compileTimeMs: compileRes.durationMs,
        memoryKb: null,
        diagnostics,
        runtimeVersion: cap.version,
      };
    }

    const runRes = await runIsolatedProcess('java', ['-Xmx256m', '-cp', sandboxDir, javaClassName], {
      cwd: sandboxDir,
      stdin,
      timeoutMs: RUN_TIMEOUT_MS,
      limits: { applyRunLimits: true, applyAddressSpaceLimit: false },
    });
    return {
      success: runRes.exitCode === 0 && !runRes.timedOut && !runRes.signal,
      stage: 'runtime',
      stdout: runRes.stdout,
      stderr: runRes.stderr.replaceAll(sandboxDir + '/', ''),
      exitCode: runRes.exitCode,
      timedOut: runRes.timedOut,
      executionTimeMs: runRes.durationMs,
      compileTimeMs: compileRes.durationMs,
      memoryKb: runRes.memoryKb,
      diagnostics,
      runtimeVersion: cap.version,
    };
  } finally {
    try {
      fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

function normalizeOutput(val: string): string {
  return val
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

/**
 * Compiles once in a single sandbox directory and runs all test cases in parallel
 * for fast multi-case test evaluation.
 */
export async function runTestSuite(
  language: SupportedLanguage,
  code: string,
  testCases: TestCaseItem[]
): Promise<{ compiled: boolean; compileError: string; results: TestRunResult[] }> {
  const limitedCases = testCases.slice(0, 15);

  const failAll = (errorMsg: string) => ({
    compiled: false,
    compileError: errorMsg,
    results: limitedCases.map((tc) => ({
      ...tc,
      actualOutput: '',
      stderr: errorMsg,
      passed: false,
      executionTimeMs: 0,
      timedOut: false,
    })),
  });

  if (!ALLOWED_LANGUAGES.has(language)) {
    return failAll(`Unsupported language: ${language}`);
  }

  const mismatch = detectLanguageMismatch(language, code);
  if (mismatch) {
    return failAll(`${mismatch.message} Switch to ${mismatch.detectedLabel} and try again.`);
  }

  // Handle Java via sandbox fallback when local javac is unavailable
  if (language === 'java' && !localJavaProbe.available) {
    const results: TestRunResult[] = [];
    for (const tc of limitedCases) {
      const run = await executeJavaViaSandbox(code, tc.input, false);
      if (run.stage === 'compile' && !run.success) {
        return failAll(run.stderr || 'Java compilation failed.');
      }
      if (run.stage === 'unavailable') {
        return failAll(run.stderr || 'Java runtime unavailable.');
      }
      const actualNorm = normalizeOutput(run.stdout);
      const expectedNorm = normalizeOutput(tc.expectedOutput);
      const passed = run.success && !run.timedOut && actualNorm === expectedNorm;
      results.push({
        ...tc,
        actualOutput: run.stdout.trim(),
        stderr: run.stderr.trim(),
        passed,
        executionTimeMs: run.executionTimeMs,
        timedOut: run.timedOut,
      });
    }
    return { compiled: true, compileError: '', results };
  }

  const cap = runtimeCapabilities[language];
  if (!cap.available) {
    return failAll(`${language} runtime is not available on this server.`);
  }

  const sandboxDir = createSandboxDir();

  try {
    let runCmd = '';
    let runArgs: string[] = [];
    let applyAddressSpaceLimit = true;

    if (language === 'c' || language === 'cpp') {
      const sourceFile = path.join(sandboxDir, language === 'c' ? 'main.c' : 'main.cpp');
      const binaryFile = path.join(sandboxDir, 'program');
      fs.writeFileSync(sourceFile, code, 'utf8');
      const compilerCmd = language === 'c' ? 'gcc' : 'g++';
      const compilerArgs =
        language === 'c'
          ? ['-std=c17', '-O1', '-Wall', sourceFile, '-o', binaryFile, '-lm']
          : ['-std=c++17', '-O1', '-Wall', sourceFile, '-o', binaryFile];
      const compileRes = await runIsolatedProcess(compilerCmd, compilerArgs, {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      if (compileRes.exitCode !== 0 || compileRes.timedOut) {
        return failAll(compileRes.stderr.replaceAll(sandboxDir + '/', '') || 'Compilation failed.');
      }
      runCmd = binaryFile;
      runArgs = [];
    } else if (language === 'python') {
      const sourceFile = path.join(sandboxDir, 'main.py');
      fs.writeFileSync(sourceFile, code, 'utf8');
      const checkRes = await runIsolatedProcess('python3', ['-I', '-m', 'py_compile', sourceFile], {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      if (checkRes.exitCode !== 0 || checkRes.timedOut) {
        return failAll(checkRes.stderr.replaceAll(sandboxDir + '/', '') || 'Python syntax error.');
      }
      runCmd = 'python3';
      runArgs = ['-I', sourceFile];
    } else if (language === 'javascript') {
      const sourceFile = path.join(sandboxDir, 'main.js');
      fs.writeFileSync(sourceFile, code, 'utf8');
      const checkRes = await runIsolatedProcess('node', ['--check', sourceFile], {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      if (checkRes.exitCode !== 0 || checkRes.timedOut) {
        return failAll(checkRes.stderr.replaceAll(sandboxDir + '/', '') || 'JavaScript syntax error.');
      }
      runCmd = 'node';
      runArgs = ['--max-old-space-size=256', '--disallow-code-generation-from-strings', sourceFile];
      applyAddressSpaceLimit = false;
    } else {
      const javaClassName = extractJavaClassName(code);
      const sourceFile = path.resolve(sandboxDir, `${javaClassName}.java`);
      if (!sourceFile.startsWith(sandboxDir + path.sep)) {
        return failAll('Invalid Java class name.');
      }
      fs.writeFileSync(sourceFile, code, 'utf8');
      const compileRes = await runIsolatedProcess('javac', [sourceFile], {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      if (compileRes.exitCode !== 0 || compileRes.timedOut) {
        return failAll(compileRes.stderr.replaceAll(sandboxDir + '/', '') || 'Java compilation failed.');
      }
      runCmd = 'java';
      runArgs = ['-Xmx256m', '-cp', sandboxDir, javaClassName];
      applyAddressSpaceLimit = false;
    }

    const results = await Promise.all(
      limitedCases.map(async (tc): Promise<TestRunResult> => {
        const runRes = await runIsolatedProcess(runCmd, runArgs, {
          cwd: sandboxDir,
          stdin: tc.input,
          timeoutMs: RUN_TIMEOUT_MS,
          limits: { applyRunLimits: true, applyAddressSpaceLimit },
        });
        const actualNorm = normalizeOutput(runRes.stdout);
        const expectedNorm = normalizeOutput(tc.expectedOutput);
        const passed =
          runRes.exitCode === 0 && !runRes.timedOut && !runRes.signal && actualNorm === expectedNorm;
        return {
          ...tc,
          actualOutput: runRes.stdout.trim(),
          stderr: runRes.stderr.replaceAll(sandboxDir + '/', '').trim(),
          passed,
          executionTimeMs: runRes.durationMs,
          timedOut: runRes.timedOut,
        };
      })
    );

    return { compiled: true, compileError: '', results };
  } finally {
    try {
      fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
