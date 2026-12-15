import type {
  CompilerDiagnostic,
  ExecutionResult,
  SupportedLanguage,
  TestCaseItem,
  TestRunResult,
} from '../types';
import { detectLanguageMismatch } from './languageDetect';

const JS_TIMEOUT_MS = 4500;
const PY_TIMEOUT_MS = 12000;
const WANDBOX_TIMEOUT_MS = 15000;

function normalizeOutput(str: string): string {
  return str
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function parseCompilerDiagnostics(language: SupportedLanguage, stderr: string): CompilerDiagnostic[] {
  const diagnostics: CompilerDiagnostic[] = [];
  if (!stderr.trim()) return diagnostics;
  const lines = stderr.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    if (language === 'c' || language === 'cpp') {
      const m = line.match(/(?:prog\.c(?:pp)?|main\.c(?:pp)?):(\d+):(\d+):\s*(error|warning|fatal error):\s*(.+)/i);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: Number(m[2]),
          severity: m[3].toLowerCase().includes('warn') ? 'warning' : 'error',
          message: m[4].trim(),
        });
      }
    } else if (language === 'java') {
      const m = line.match(/(?:prog|Main)\.java:(\d+):\s*(error|warning):\s*(.+)/i);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: null,
          severity: m[2].toLowerCase().includes('warn') ? 'warning' : 'error',
          message: m[3].trim(),
        });
      }
    } else if (language === 'python') {
      const m = line.match(/File "(?:<exec>|main\.py|<string>)", line (\d+)/i);
      if (m) {
        const lastNonEmpty = [...lines].reverse().find((l) => l.trim().length > 0 && !l.trim().startsWith('^')) || line;
        diagnostics.push({
          line: Number(m[1]),
          column: null,
          severity: 'error',
          message: lastNonEmpty.trim(),
        });
      }
    } else if (language === 'javascript') {
      const m = line.match(/(?:<anonymous>|main\.js):(\d+):(\d+)/);
      if (m) {
        diagnostics.push({
          line: Number(m[1]),
          column: Number(m[2]),
          severity: 'error',
          message: lines[0]?.trim() || line,
        });
      }
    }
  }

  return diagnostics.slice(0, 15);
}

// ---------------------------------------------------------------------------
// 1. JavaScript Sandboxed Web Worker Runner (100% local, zero network)
// ---------------------------------------------------------------------------
async function runJavaScriptInWorker(
  code: string,
  stdin: string,
  compileOnly: boolean
): Promise<ExecutionResult> {
  const started = performance.now();

  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    return {
      success: false,
      stage: 'unavailable',
      stdout: '',
      stderr: 'Web Workers are not available in this browser environment.',
      exitCode: 1,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [],
      runtimeVersion: 'Browser JS Engine',
    };
  }

  const workerSource = `
    self.onmessage = function(ev) {
      var payload = ev.data || {};
      var code = String(payload.code || '');
      var stdin = String(payload.stdin || '');
      var compileOnly = Boolean(payload.compileOnly);

      var stdoutChunks = [];
      var stderrChunks = [];
      var stdinLines = stdin.length > 0 ? stdin.replace(/\\r\\n/g, '\\n').split('\\n') : [];
      var stdinCursor = 0;

      function formatArg(a) {
        if (typeof a === 'string') return a;
        if (a === undefined) return 'undefined';
        if (a === null) return 'null';
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }

      var customConsole = {
        log: function() {
          var parts = [];
          for (var i = 0; i < arguments.length; i++) parts.push(formatArg(arguments[i]));
          stdoutChunks.push(parts.join(' ') + '\\n');
        },
        info: function() {
          var parts = [];
          for (var i = 0; i < arguments.length; i++) parts.push(formatArg(arguments[i]));
          stdoutChunks.push(parts.join(' ') + '\\n');
        },
        warn: function() {
          var parts = [];
          for (var i = 0; i < arguments.length; i++) parts.push(formatArg(arguments[i]));
          stderrChunks.push(parts.join(' ') + '\\n');
        },
        error: function() {
          var parts = [];
          for (var i = 0; i < arguments.length; i++) parts.push(formatArg(arguments[i]));
          stderrChunks.push(parts.join(' ') + '\\n');
        },
        dir: function(obj) {
          stdoutChunks.push(formatArg(obj) + '\\n');
        }
      };

      var mockFs = {
        readFileSync: function(fd) {
          if (fd === 0 || fd === '/dev/stdin') return stdin;
          throw new Error('File system access is sandboxed in browser mode (only stdin fd=0 is supported).');
        }
      };

      var mockProcess = {
        stdin: {
          fd: 0,
          read: function() { return stdin; }
        },
        stdout: {
          write: function(chunk) { stdoutChunks.push(String(chunk)); return true; }
        },
        stderr: {
          write: function(chunk) { stderrChunks.push(String(chunk)); return true; }
        },
        argv: ['node', 'main.js'],
        env: {},
        exit: function(code) {
          var err = new Error('__CODELOOP_EXIT__');
          err.__exitCode = typeof code === 'number' ? code : 0;
          throw err;
        }
      };

      function mockRequire(mod) {
        if (mod === 'fs' || mod === 'node:fs') return mockFs;
        throw new Error('Module "' + mod + '" is not available in browser sandbox mode.');
      }

      function mockReadline() {
        if (stdinCursor < stdinLines.length) {
          return stdinLines[stdinCursor++];
        }
        return '';
      }

      var t0 = performance.now();
      var fn;
      try {
        fn = new Function(
          'console',
          'require',
          'process',
          'readline',
          'prompt',
          '"use strict";\\n' + code
        );
      } catch (syntaxErr) {
        var compileMs = Math.round(performance.now() - t0);
        self.postMessage({
          success: false,
          stage: 'compile',
          stdout: '',
          stderr: (syntaxErr && (syntaxErr.stack || syntaxErr.message)) || String(syntaxErr),
          exitCode: 1,
          compileTimeMs: compileMs,
          executionTimeMs: 0
        });
        return;
      }

      var compileMs = Math.round(performance.now() - t0);
      if (compileOnly) {
        self.postMessage({
          success: true,
          stage: 'compile',
          stdout: 'Syntax check passed (Browser JavaScript Engine).',
          stderr: '',
          exitCode: 0,
          compileTimeMs: compileMs,
          executionTimeMs: 0
        });
        return;
      }

      var runStart = performance.now();
      try {
        fn(customConsole, mockRequire, mockProcess, mockReadline, mockReadline);
        var runMs = Math.round(performance.now() - runStart);
        self.postMessage({
          success: true,
          stage: 'runtime',
          stdout: stdoutChunks.join(''),
          stderr: stderrChunks.join(''),
          exitCode: 0,
          compileTimeMs: compileMs,
          executionTimeMs: runMs
        });
      } catch (runErr) {
        var runMsErr = Math.round(performance.now() - runStart);
        if (runErr && runErr.message === '__CODELOOP_EXIT__') {
          var codeExit = runErr.__exitCode || 0;
          self.postMessage({
            success: codeExit === 0,
            stage: 'runtime',
            stdout: stdoutChunks.join(''),
            stderr: stderrChunks.join(''),
            exitCode: codeExit,
            compileTimeMs: compileMs,
            executionTimeMs: runMsErr
          });
          return;
        }
        var errText = (runErr && (runErr.stack || runErr.message)) || String(runErr);
        stderrChunks.push(errText);
        self.postMessage({
          success: false,
          stage: 'runtime',
          stdout: stdoutChunks.join(''),
          stderr: stderrChunks.join('\\n').trim(),
          exitCode: 1,
          compileTimeMs: compileMs,
          executionTimeMs: runMsErr
        });
      }
    };
  `;

  return new Promise<ExecutionResult>((resolve) => {
    const blob = new Blob([workerSource], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    let settled = false;

    const cleanup = () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        success: false,
        stage: 'runtime',
        stdout: '',
        stderr: `Execution timed out after ${JS_TIMEOUT_MS}ms. Check for infinite loops.`,
        exitCode: 124,
        timedOut: true,
        executionTimeMs: JS_TIMEOUT_MS,
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: [{ line: null, column: null, severity: 'error', message: 'Time limit exceeded' }],
        runtimeVersion: 'Browser JS (V8/SpiderMonkey Worker)',
      });
    }, JS_TIMEOUT_MS);

    worker.onmessage = (event) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      const res = event.data as {
        success: boolean;
        stage: 'compile' | 'runtime';
        stdout: string;
        stderr: string;
        exitCode: number;
        compileTimeMs: number;
        executionTimeMs: number;
      };
      resolve({
        success: res.success,
        stage: res.stage,
        stdout: res.stdout || '',
        stderr: res.stderr || '',
        exitCode: res.exitCode,
        timedOut: false,
        executionTimeMs: res.executionTimeMs || Math.round(performance.now() - started),
        compileTimeMs: res.compileTimeMs || 0,
        memoryKb: null,
        diagnostics: parseCompilerDiagnostics('javascript', res.stderr || ''),
        runtimeVersion: 'Browser JS (Sandboxed Worker)',
      });
    };

    worker.onerror = (err) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      const message = err.message || 'JavaScript worker error';
      resolve({
        success: false,
        stage: 'runtime',
        stdout: '',
        stderr: message,
        exitCode: 1,
        timedOut: false,
        executionTimeMs: Math.round(performance.now() - started),
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: [{ line: err.lineno || null, column: err.colno || null, severity: 'error', message }],
        runtimeVersion: 'Browser JS (Sandboxed Worker)',
      });
    };

    worker.postMessage({ code, stdin, compileOnly });
  });
}

// ---------------------------------------------------------------------------
// 2. Python 3 Real CPython WebAssembly Runner (Pyodide inside Web Worker)
// ---------------------------------------------------------------------------
let pyWorker: Worker | null = null;
let pyWorkerUrl: string | null = null;
let pyRequestCounter = 0;

function resetPyWorker() {
  if (pyWorker) {
    pyWorker.terminate();
    pyWorker = null;
  }
  if (pyWorkerUrl) {
    URL.revokeObjectURL(pyWorkerUrl);
    pyWorkerUrl = null;
  }
}

function getOrCreatePyWorker(): Worker {
  if (pyWorker) return pyWorker;

  const pyWorkerSource = `
    var pyodidePromise = null;

    async function getPyodide() {
      if (!pyodidePromise) {
        pyodidePromise = (async function() {
          importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.5/full/pyodide.js');
          return await loadPyodide({
            indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/'
          });
        })();
      }
      return pyodidePromise;
    }

    self.onmessage = async function(ev) {
      var msg = ev.data || {};
      var id = msg.id;
      var code = String(msg.code || '');
      var stdin = String(msg.stdin || '');
      var compileOnly = Boolean(msg.compileOnly);

      var t0 = performance.now();
      try {
        var pyodide = await getPyodide();
        pyodide.globals.set('__codeloop_code__', code);
        pyodide.globals.set('__codeloop_stdin__', stdin);
        pyodide.globals.set('__codeloop_compile_only__', compileOnly);

        var pyHarness = [
          'import sys, io, traceback',
          '__out_buf = io.StringIO()',
          '__err_buf = io.StringIO()',
          '__old_in, __old_out, __old_err = sys.stdin, sys.stdout, sys.stderr',
          'sys.stdin = io.StringIO(__codeloop_stdin__)',
          'sys.stdout = __out_buf',
          'sys.stderr = __err_buf',
          '__stage = "compile"',
          '__ok = True',
          'try:',
          '    __compiled = compile(__codeloop_code__, "main.py", "exec")',
          '    if not __codeloop_compile_only__:',
          '        __stage = "runtime"',
          '        __ns = {"__name__": "__main__"}',
          '        exec(__compiled, __ns)',
          'except SystemExit as __se:',
          '    if __se.code not in (None, 0):',
          '        __ok = False',
          '        __err_buf.write("SystemExit: " + str(__se.code) + "\\n")',
          'except SyntaxError:',
          '    __ok = False',
          '    __stage = "compile"',
          '    traceback.print_exc(file=__err_buf)',
          'except Exception:',
          '    __ok = False',
          '    __stage = "runtime"',
          '    traceback.print_exc(file=__err_buf)',
          'finally:',
          '    sys.stdin, sys.stdout, sys.stderr = __old_in, __old_out, __old_err',
          '__result = (__ok, __stage, __out_buf.getvalue(), __err_buf.getvalue(), sys.version.split()[0])'
        ].join('\\n');

        var execStart = performance.now();
        await pyodide.runPythonAsync(pyHarness);
        var pyRes = pyodide.globals.get('__result').toJs();
        var elapsed = Math.round(performance.now() - execStart);

        self.postMessage({
          id: id,
          success: Boolean(pyRes[0]),
          stage: String(pyRes[1] || 'runtime'),
          stdout: String(pyRes[2] || ''),
          stderr: String(pyRes[3] || ''),
          pyVersion: String(pyRes[4] || '3.12'),
          executionTimeMs: elapsed,
          compileTimeMs: Math.max(0, Math.round(execStart - t0))
        });
      } catch (err) {
        self.postMessage({
          id: id,
          success: false,
          stage: 'unavailable',
          stdout: '',
          stderr: (err && err.message) ? err.message : String(err),
          pyVersion: '3.12',
          executionTimeMs: Math.round(performance.now() - t0),
          compileTimeMs: 0
        });
      }
    };
  `;

  const blob = new Blob([pyWorkerSource], { type: 'application/javascript' });
  pyWorkerUrl = URL.createObjectURL(blob);
  pyWorker = new Worker(pyWorkerUrl);
  return pyWorker;
}

async function runPythonInWorker(
  code: string,
  stdin: string,
  compileOnly: boolean
): Promise<ExecutionResult> {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    return {
      success: false,
      stage: 'unavailable',
      stdout: '',
      stderr: 'Web Workers are not available in this browser environment.',
      exitCode: 1,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [],
      runtimeVersion: 'Python 3 (Browser)',
    };
  }

  const worker = getOrCreatePyWorker();
  const reqId = ++pyRequestCounter;

  return new Promise<ExecutionResult>((resolve) => {
    let settled = false;

    // First Pyodide bootstrap downloads ~8MB wasm once, so allow generous init timeout
    const timeoutMs = reqId === 1 ? 30000 : PY_TIMEOUT_MS;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resetPyWorker();
      resolve({
        success: false,
        stage: 'runtime',
        stdout: '',
        stderr: `Python execution timed out after ${Math.round(timeoutMs / 1000)}s. Check for infinite loops or missing stdin input.`,
        exitCode: 124,
        timedOut: true,
        executionTimeMs: timeoutMs,
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: [{ line: null, column: null, severity: 'error', message: 'Time limit exceeded' }],
        runtimeVersion: 'Python 3 (Pyodide WebAssembly)',
      });
    }, timeoutMs);

    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        id: number;
        success: boolean;
        stage: 'compile' | 'runtime' | 'unavailable';
        stdout: string;
        stderr: string;
        pyVersion: string;
        executionTimeMs: number;
        compileTimeMs: number;
      };
      if (!data || data.id !== reqId) return;
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);

      resolve({
        success: data.success,
        stage: data.stage,
        stdout: data.success && compileOnly && !data.stdout ? 'Syntax check passed (Python 3).' : data.stdout,
        stderr: data.stderr,
        exitCode: data.success ? 0 : 1,
        timedOut: false,
        executionTimeMs: data.executionTimeMs,
        compileTimeMs: data.compileTimeMs,
        memoryKb: null,
        diagnostics: parseCompilerDiagnostics('python', data.stderr || ''),
        runtimeVersion: `Python ${data.pyVersion} (WebAssembly)`,
      });
    };

    const onError = (err: ErrorEvent) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resetPyWorker();
      resolve({
        success: false,
        stage: 'unavailable',
        stdout: '',
        stderr: err.message || 'Could not load browser Python runtime. Please check your internet connection.',
        exitCode: 1,
        timedOut: false,
        executionTimeMs: 0,
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: [],
        runtimeVersion: 'Python 3 (WebAssembly)',
      });
    };

    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id: reqId, code, stdin, compileOnly });
  });
}

// ---------------------------------------------------------------------------
// 3. C, C++, Java Runner via Public Wandbox Compiler Sandbox (Static Mode)
// ---------------------------------------------------------------------------
interface WandboxResponse {
  status?: string;
  signal?: string | null;
  compiler_output?: string;
  compiler_error?: string;
  compiler_message?: string;
  program_output?: string;
  program_error?: string;
  program_message?: string;
}

function quickStaticSyntaxCheck(language: 'c' | 'cpp' | 'java', code: string): CompilerDiagnostic[] {
  const diags: CompilerDiagnostic[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  const lines = code.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const stripped = line.replace(/\/\/.*$/, '').replace(/"(?:\\.|[^"\\])*"/g, '""').replace(/'(?:\\.|[^'\\])*'/g, "''");
    for (const ch of stripped) {
      if (ch === '{') braceDepth++;
      else if (ch === '}') braceDepth--;
      else if (ch === '(') parenDepth++;
      else if (ch === ')') parenDepth--;
    }
    if (braceDepth < 0) {
      diags.push({ line: idx + 1, column: null, severity: 'error', message: 'Unexpected closing brace "}"' });
      braceDepth = 0;
    }
    if (parenDepth < 0) {
      diags.push({ line: idx + 1, column: null, severity: 'error', message: 'Unexpected closing parenthesis ")"' });
      parenDepth = 0;
    }
  });

  if (braceDepth > 0) {
    diags.push({ line: lines.length, column: null, severity: 'error', message: `Missing ${braceDepth} closing brace(s) "}"` });
  }
  if (parenDepth > 0) {
    diags.push({ line: lines.length, column: null, severity: 'error', message: `Missing ${parenDepth} closing parenthesis ")"` });
  }
  if ((language === 'c' || language === 'cpp') && !/\bint\s+main\s*\(/.test(code)) {
    diags.push({ line: 1, column: null, severity: 'warning', message: 'No int main() entry point found.' });
  }
  if (language === 'java' && !/\bpublic\s+static\s+void\s+main\s*\(/.test(code)) {
    diags.push({ line: 1, column: null, severity: 'warning', message: 'No public static void main(String[] args) entry point found.' });
  }

  return diags;
}

async function runCompiledLanguageViaWandbox(
  language: 'c' | 'cpp' | 'java',
  code: string,
  stdin: string,
  compileOnly: boolean
): Promise<ExecutionResult> {
  const started = performance.now();
  const compilerMap: Record<'c' | 'cpp' | 'java', { compiler: string; options: string; label: string }> = {
    c: { compiler: 'gcc-13.2.0-c', options: 'c17,warning', label: 'GCC C17 (Cloud Sandbox)' },
    cpp: { compiler: 'gcc-13.2.0', options: 'c++17,warning', label: 'G++ C++17 (Cloud Sandbox)' },
    java: { compiler: 'openjdk-jdk-22+36', options: '', label: 'OpenJDK 22 (Cloud Sandbox)' },
  };

  const cfg = compilerMap[language];
  // Wandbox compiles Java into prog.java, so remove `public ` before `class <Name>` to avoid filename mismatch
  const preparedCode =
    language === 'java' ? code.replace(/\bpublic\s+(class\s+[A-Za-z_]\w*)/g, '$1') : code;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), WANDBOX_TIMEOUT_MS);

  try {
    const res = await fetch('https://wandbox.org/api/compile.json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        compiler: cfg.compiler,
        code: preparedCode,
        options: cfg.options,
        stdin: compileOnly ? '' : stdin,
      }),
    });

    window.clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Compiler sandbox returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as WandboxResponse;
    const elapsed = Math.round(performance.now() - started);
    const compilerErr = (data.compiler_error || '').trim();
    const programOut = data.program_output || '';
    const programErr = (data.program_error || '').trim();
    const exitCode = data.status !== undefined && data.status !== null ? Number(data.status) : 0;

    // Detect compile failure: non-zero exit with compiler_error and no program output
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
        diagnostics: parseCompilerDiagnostics(language, compilerErr),
        runtimeVersion: cfg.label,
      };
    }

    if (compileOnly) {
      return {
        success: true,
        stage: 'compile',
        stdout: `Compilation succeeded (${cfg.label}).`,
        stderr: compilerErr,
        exitCode: 0,
        timedOut: false,
        executionTimeMs: 0,
        compileTimeMs: elapsed,
        memoryKb: null,
        diagnostics: parseCompilerDiagnostics(language, compilerErr),
        runtimeVersion: cfg.label,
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
      diagnostics: parseCompilerDiagnostics(language, combinedErr || compilerErr),
      runtimeVersion: cfg.label,
    };
  } catch (err) {
    window.clearTimeout(timer);
    const localDiags = quickStaticSyntaxCheck(language, code);
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      success: false,
      stage: 'unavailable',
      stdout: '',
      stderr: isAbort
        ? `Cloud ${language.toUpperCase()} compiler timed out. Try again, or switch to Python 3 / JavaScript which execute offline directly in your browser.`
        : `Could not reach cloud ${language.toUpperCase()} compiler (${err instanceof Error ? err.message : 'offline'}). Python 3 and JavaScript run 100% locally in your browser without a server.`,
      exitCode: 1,
      timedOut: isAbort,
      executionTimeMs: Math.round(performance.now() - started),
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: localDiags,
      runtimeVersion: `${cfg.label} (Unavailable)`,
    };
  }
}

// ---------------------------------------------------------------------------
// Public Entry Points for Standalone Browser Mode
// ---------------------------------------------------------------------------
export async function browserExecuteCode(
  language: SupportedLanguage,
  code: string,
  stdin = '',
  compileOnly = false
): Promise<ExecutionResult> {
  if (!code || !code.trim()) {
    return {
      success: false,
      stage: 'compile',
      stdout: '',
      stderr: 'Cannot compile empty source code.',
      exitCode: 1,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [{ line: 1, column: 1, severity: 'error', message: 'Source code is empty.' }],
      runtimeVersion: 'Browser Runtime',
    };
  }

  const mismatch = detectLanguageMismatch(language, code);
  if (mismatch) {
    return {
      success: false,
      stage: 'mismatch',
      detectedLanguage: mismatch.detected,
      stdout: '',
      stderr: `${mismatch.message} Switch the language selector to ${mismatch.detectedLabel} or write valid ${mismatch.selectedLabel} code.`,
      exitCode: 1,
      timedOut: false,
      executionTimeMs: 0,
      compileTimeMs: 0,
      memoryKb: null,
      diagnostics: [{ line: 1, column: 1, severity: 'error', message: mismatch.message }],
      runtimeVersion: `${mismatch.selectedLabel} (Language Check)`,
    };
  }

  if (language === 'javascript') {
    return runJavaScriptInWorker(code, stdin, compileOnly);
  }
  if (language === 'python') {
    return runPythonInWorker(code, stdin, compileOnly);
  }
  return runCompiledLanguageViaWandbox(language, code, stdin, compileOnly);
}

export async function browserRunTestSuite(
  language: SupportedLanguage,
  code: string,
  testCases: TestCaseItem[]
): Promise<{
  compiled: boolean;
  compileError: string;
  results: TestRunResult[];
  passedCount: number;
  failedCount: number;
}> {
  const mismatch = detectLanguageMismatch(language, code);
  if (mismatch) {
    return {
      compiled: false,
      compileError: `${mismatch.message} Switch the language selector to ${mismatch.detectedLabel} or write valid ${mismatch.selectedLabel} code.`,
      results: [],
      passedCount: 0,
      failedCount: testCases.length,
    };
  }

  // First syntax/compile check for JS & Python (instant locally)
  if (language === 'javascript' || language === 'python') {
    const check = await browserExecuteCode(language, code, '', true);
    if (!check.success) {
      return {
        compiled: false,
        compileError: check.stderr || 'Syntax check failed.',
        results: [],
        passedCount: 0,
        failedCount: testCases.length,
      };
    }
  }

  const results: TestRunResult[] = [];
  let passedCount = 0;
  let failedCount = 0;

  for (const tc of testCases) {
    const run = await browserExecuteCode(language, code, tc.input || '', false);
    if (run.stage === 'compile' && !run.success) {
      return {
        compiled: false,
        compileError: run.stderr || 'Compilation failed.',
        results: [],
        passedCount: 0,
        failedCount: testCases.length,
      };
    }

    const actualNormalized = normalizeOutput(run.stdout);
    const expectedNormalized = normalizeOutput(tc.expectedOutput || '');
    const passed = run.success && !run.timedOut && actualNormalized === expectedNormalized;

    if (passed) passedCount++;
    else failedCount++;

    results.push({
      ...tc,
      actualOutput: run.stdout,
      stderr: run.stderr,
      passed,
      executionTimeMs: run.executionTimeMs,
      timedOut: run.timedOut,
    });
  }

  return {
    compiled: true,
    compileError: '',
    results,
    passedCount,
    failedCount,
  };
}
