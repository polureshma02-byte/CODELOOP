import { spawn, execFileSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { detectLanguageMismatch } from '../src/lib/languageDetect.ts';
import type { CompilerDiagnostic, ExecutionResult, SupportedLanguage, TestCaseItem, TestRunResult } from '../src/types.ts';

const ALLOWED_LANGUAGES = new Set<SupportedLanguage>(['c', 'cpp', 'python', 'java', 'javascript']);
const COMPILE_TIMEOUT_MS = 8000;
const RUN_TIMEOUT_MS = 4000;
const MAX_OUTPUT_BYTES = 64 * 1024;
const MAX_CODE_BYTES = 50 * 1024;
const MAX_STDIN_BYTES = 16 * 1024;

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

export const runtimeCapabilities: Record<SupportedLanguage, ToolInfo> = {
  c: probeTool('gcc', ['--version']),
  cpp: probeTool('g++', ['--version']),
  python: probeTool('python3', ['--version']),
  javascript: probeTool('node', ['--version']),
  java: probeTool('javac', ['-version']),
};

function sanitizeEnv(workDir: string): NodeJS.ProcessEnv {
  return {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: workDir,
    TMPDIR: workDir,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1',
  };
}

interface SpawnOutcome {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
  memoryKb: number | null;
}

function runIsolatedProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs: number }
): Promise<SpawnOutcome> {
  return new Promise((resolve) => {
    const start = process.hrtime.bigint();
    let stdout = '';
    let stderr = '';
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let timedOut = false;

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: sanitizeEnv(options.cwd),
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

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
      const durationMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - start) / 1e6));
      resolve({
        stdout,
        stderr: stderr ? `${stderr}\n${err.message}` : err.message,
        exitCode: 1,
        timedOut,
        durationMs,
        memoryKb: null,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      const durationMs = Math.max(1, Math.round(Number(process.hrtime.bigint() - start) / 1e6));
      if (stdoutTruncated) stdout += '\n... [output truncated at 64 KB]';
      if (stderrTruncated) stderr += '\n... [stderr truncated at 64 KB]';
      if (timedOut) {
        stderr = (stderr ? stderr + '\n' : '') + `Execution terminated: exceeded ${options.timeoutMs / 1000}s time limit (possible infinite loop).`;
      }
      resolve({
        stdout,
        stderr,
        exitCode: code,
        timedOut,
        durationMs,
        memoryKb: null,
      });
    });

    if (options.stdin !== undefined && options.stdin.length > 0) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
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
        diagnostics.push({
          line: Number(m[1]),
          column: null,
          severity: 'error',
          message: lines[lines.length - 1]?.trim() || 'Python error',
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
      const m = raw.match(/Main\.java:(\d+):\s*(error|warning):\s*(.+)/);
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
    throw new Error('Code exceeds maximum allowed size (50 KB).');
  }
  if (typeof stdin !== 'string' || Buffer.byteLength(stdin, 'utf8') > MAX_STDIN_BYTES) {
    throw new Error('Standard input exceeds maximum allowed size (16 KB).');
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

  const cap = runtimeCapabilities[language];
  if (!cap.available) {
    return {
      success: false,
      stage: 'unavailable',
      stdout: '',
      stderr:
        language === 'java'
          ? 'OpenJDK (javac/java) is not installed in this preview container. Use C, C++, Python, or JavaScript for live compilation here, or deploy with the included Docker configuration (which installs OpenJDK 17) to run Java.'
          : `${language} runtime is not available on this server.`,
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

      // Use -O0 for fast interactive compilation instead of heavy -O2 passes
      const compilerCmd = language === 'c' ? 'gcc' : 'g++';
      const compilerArgs =
        language === 'c'
          ? ['-O0', '-Wall', sourceFile, '-o', binaryFile, '-lm']
          : ['-std=c++17', '-O0', '-Wall', sourceFile, '-o', binaryFile];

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
      });

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut,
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

      // Single-process execution (python3 reports syntax errors directly with line numbers)
      const runRes = await runIsolatedProcess('python3', ['-I', sourceFile], {
        cwd: sandboxDir,
        stdin,
        timeoutMs: RUN_TIMEOUT_MS,
      });
      const cleanRunStderr = runRes.stderr.replaceAll(sandboxDir + '/', '');
      const isSyntaxErr = /SyntaxError:|IndentationError:|TabError:/.test(cleanRunStderr);

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut,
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

      // Single-process execution (node reports syntax errors directly with line numbers)
      const runRes = await runIsolatedProcess('node', ['--disallow-code-generation-from-strings', sourceFile], {
        cwd: sandboxDir,
        stdin,
        timeoutMs: RUN_TIMEOUT_MS,
      });
      const cleanRunStderr = runRes.stderr.replaceAll(sandboxDir + '/', '');
      const isSyntaxErr = /SyntaxError:/.test(cleanRunStderr);

      return {
        success: runRes.exitCode === 0 && !runRes.timedOut,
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

    // Java (when OpenJDK is installed on host)
    const sourceFile = path.join(sandboxDir, 'Main.java');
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

    const runRes = await runIsolatedProcess('java', ['-Xmx128m', '-cp', sandboxDir, 'Main'], {
      cwd: sandboxDir,
      stdin,
      timeoutMs: RUN_TIMEOUT_MS,
    });
    return {
      success: runRes.exitCode === 0 && !runRes.timedOut,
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

  const cap = runtimeCapabilities[language];
  if (!cap.available) {
    return failAll(
      language === 'java'
        ? 'OpenJDK (javac/java) is not installed in this preview container.'
        : `${language} runtime is not available on this server.`
    );
  }

  const sandboxDir = createSandboxDir();

  try {
    let runCmd = '';
    let runArgs: string[] = [];

    if (language === 'c' || language === 'cpp') {
      const sourceFile = path.join(sandboxDir, language === 'c' ? 'main.c' : 'main.cpp');
      const binaryFile = path.join(sandboxDir, 'program');
      fs.writeFileSync(sourceFile, code, 'utf8');
      const compilerCmd = language === 'c' ? 'gcc' : 'g++';
      const compilerArgs =
        language === 'c'
          ? ['-O0', '-Wall', sourceFile, '-o', binaryFile, '-lm']
          : ['-std=c++17', '-O0', '-Wall', sourceFile, '-o', binaryFile];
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
      runArgs = ['--disallow-code-generation-from-strings', sourceFile];
    } else {
      const sourceFile = path.join(sandboxDir, 'Main.java');
      fs.writeFileSync(sourceFile, code, 'utf8');
      const compileRes = await runIsolatedProcess('javac', [sourceFile], {
        cwd: sandboxDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      if (compileRes.exitCode !== 0 || compileRes.timedOut) {
        return failAll(compileRes.stderr.replaceAll(sandboxDir + '/', '') || 'Java compilation failed.');
      }
      runCmd = 'java';
      runArgs = ['-Xmx128m', '-cp', sandboxDir, 'Main'];
    }

    const results = await Promise.all(
      limitedCases.map(async (tc): Promise<TestRunResult> => {
        const runRes = await runIsolatedProcess(runCmd, runArgs, {
          cwd: sandboxDir,
          stdin: tc.input,
          timeoutMs: RUN_TIMEOUT_MS,
        });
        const actualNorm = normalizeOutput(runRes.stdout);
        const expectedNorm = normalizeOutput(tc.expectedOutput);
        const passed = runRes.exitCode === 0 && !runRes.timedOut && actualNorm === expectedNorm;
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
