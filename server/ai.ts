import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import { detectLanguageMismatch } from '../src/lib/languageDetect.ts';
import { executeCode, runTestSuite } from './compiler.ts';
import type {
  ComplexityResult,
  DebugResult,
  DifficultyLevel,
  EvaluationResult,
  ExplanationResult,
  OptimizationResult,
  SupportedLanguage,
  TestCaseItem,
} from '../src/types.ts';

// Active Gemini models per platform guidelines: ultra-fast gemini-3.5-flash-lite (MINIMAL) primary + gemini-4-hydrogen (LOW) fallback
const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-4-hydrogen';

const MODEL_ATTEMPTS: { model: string; thinkingLevel: ThinkingLevel }[] = [
  { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.MINIMAL },
  { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.LOW },
];

function isTransientAiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed/i.test(msg);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Set it in Settings > Secrets.');
  }
  if (cachedAiClient && cachedApiKey === apiKey) {
    return cachedAiClient;
  }
  cachedApiKey = apiKey;
  cachedAiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return cachedAiClient;
}

// Short-lived in-memory LRU cache for deterministic code analysis requests
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX_ENTRIES = 120;
const aiResponseCache = new Map<string, { value: unknown; expiresAt: number }>();

function getCacheKey(namespace: string, payload: unknown): string {
  return crypto.createHash('sha256').update(`${namespace}:${JSON.stringify(payload)}`).digest('hex');
}

function readCache<T>(key: string): T | null {
  const entry = aiResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    aiResponseCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function writeCache<T>(key: string, value: T): void {
  if (aiResponseCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = aiResponseCache.keys().next().value;
    if (oldestKey) aiResponseCache.delete(oldestKey);
  }
  aiResponseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function callJsonModel<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  cacheKey?: string;
}): Promise<T> {
  if (params.cacheKey) {
    const hit = readCache<T>(params.cacheKey);
    if (hit !== null) return hit;
  }

  const ai = getAiClient();
  let lastErr: unknown;

  for (const cfg of MODEL_ATTEMPTS) {
    for (let retry = 0; retry < 2; retry++) {
      try {
        const response = await ai.models.generateContent({
          model: cfg.model,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.schema,
            thinkingConfig: {
              thinkingLevel: cfg.thinkingLevel,
            },
          },
        });

        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('AI returned an empty response.');
        }
        const parsed = JSON.parse(text) as T;
        if (params.cacheKey) {
          writeCache(params.cacheKey, parsed);
        }
        return parsed;
      } catch (err) {
        lastErr = err;
        if (retry === 0 && isTransientAiError(err)) {
          await sleep(700);
          continue;
        }
        break;
      }
    }
  }
  throw lastErr;
}

export async function generateCodeWithAi(params: {
  prompt: string;
  language: SupportedLanguage;
  difficulty: DifficultyLevel;
}): Promise<{ title: string; code: string; sampleInput: string; expectedOutput: string; notes: string }> {
  const langLabel =
    params.language === 'cpp'
      ? 'C++17'
      : params.language === 'c'
        ? 'C (C11/GCC)'
        : params.language === 'javascript'
          ? 'JavaScript (Node.js using fs.readFileSync(0, "utf8") for stdin)'
          : params.language === 'java'
            ? 'Java (public class Main)'
            : 'Python 3';

  return callJsonModel({
    systemInstruction: `You are CodeLoop, an expert programming mentor.
Generate clean, concise, directly runnable ${langLabel} code at ${params.difficulty} level.
Rules:
- Java public class MUST be named Main.
- Node.js reads stdin with fs.readFileSync(0, 'utf8') when needed.
- No markdown code fences inside the code field.
- Provide concise notes (1-2 sentences) and exact sampleInput/expectedOutput.`,
    prompt: `Task: ${params.prompt}\nLanguage: ${langLabel}\nDifficulty: ${params.difficulty}`,
    schema: {
      type: Type.OBJECT,
      required: ['title', 'code', 'sampleInput', 'expectedOutput', 'notes'],
      properties: {
        title: { type: Type.STRING, description: 'Concise program title (3-6 words)' },
        code: { type: Type.STRING, description: 'Complete runnable source code with no markdown fences' },
        sampleInput: { type: Type.STRING, description: 'Sample stdin (empty string if none)' },
        expectedOutput: { type: Type.STRING, description: 'Expected stdout for sampleInput' },
        notes: { type: Type.STRING, description: 'Brief 1-2 sentence approach summary' },
      },
    },
  });
}

export async function explainCodeWithAi(params: {
  code: string;
  language: SupportedLanguage;
  beginnerFriendly: boolean;
  focusMode: 'full' | 'line-by-line' | 'functions' | 'algorithms';
}): Promise<ExplanationResult> {
  const mismatch = detectLanguageMismatch(params.language, params.code);
  const mismatchHint = mismatch
    ? ` IMPORTANT: Note clearly in the summary that ${mismatch.message}`
    : '';
  const tone = params.beginnerFriendly
    ? 'Use simple, crystal-clear everyday English.'
    : 'Use concise, accurate CS terminology.';

  return callJsonModel<ExplanationResult>({
    cacheKey: getCacheKey('explain', params),
    systemInstruction: `You are CodeLoop's AI Code Explainer. ${tone} Keep every field concise and direct while emphasizing ${params.focusMode} analysis.${mismatchHint}`,
    prompt: `Explain this ${params.language} program:\n\n${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: ['summary', 'algorithmOverview', 'lineByLine', 'functions', 'variablesAndLoops', 'workedExample'],
      properties: {
        summary: { type: Type.STRING },
        algorithmOverview: { type: Type.STRING },
        lineByLine: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['lines', 'explanation'],
            properties: {
              lines: { type: Type.STRING, description: 'Line or line range, e.g. Lines 1-3' },
              explanation: { type: Type.STRING },
            },
          },
        },
        functions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['name', 'purpose', 'parameters', 'returns'],
            properties: {
              name: { type: Type.STRING },
              purpose: { type: Type.STRING },
              parameters: { type: Type.STRING },
              returns: { type: Type.STRING },
            },
          },
        },
        variablesAndLoops: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['name', 'role'],
            properties: {
              name: { type: Type.STRING },
              role: { type: Type.STRING },
            },
          },
        },
        workedExample: {
          type: Type.OBJECT,
          required: ['input', 'trace', 'expectedOutput'],
          properties: {
            input: { type: Type.STRING },
            trace: { type: Type.STRING },
            expectedOutput: { type: Type.STRING },
          },
        },
      },
    },
  });
}

export async function debugCodeWithAi(params: {
  code: string;
  language: SupportedLanguage;
  stdin?: string;
}): Promise<DebugResult> {
  // Fast instant feedback if code clearly belongs to another programming language
  const mismatch = detectLanguageMismatch(params.language, params.code);
  if (mismatch) {
    return {
      verifiedWithCompiler: true,
      compilerStatus: `Language Mismatch (${mismatch.detectedLabel} code in ${mismatch.selectedLabel} mode)`,
      hasErrors: true,
      summary: `${mismatch.message} Switch your language selector to ${mismatch.detectedLabel} to run or debug this code properly.`,
      issues: [
        {
          errorType: 'Language Mismatch',
          location: 'Line 1',
          reason: mismatch.message,
          whyItHappened: `The editor is currently set to ${mismatch.selectedLabel}, but the syntax matches ${mismatch.detectedLabel}.`,
          suggestedCorrection: `Switch the language dropdown to ${mismatch.detectedLabel} and run again.`,
        },
      ],
      correctedCode: params.code,
      fixExplanation: `No code edits required — simply switch the selected language from ${mismatch.selectedLabel} to ${mismatch.detectedLabel}.`,
    };
  }

  const cacheKey = getCacheKey('debug', params);
  const cached = readCache<DebugResult>(cacheKey);
  if (cached) return cached;

  // Always verify against the real compiler/runtime first before diagnosing
  const execCheck = await executeCode({
    language: params.language,
    code: params.code,
    stdin: params.stdin ?? '',
  });

  const verifiedWithCompiler = execCheck.stage !== 'unavailable';
  const compilerSummary = verifiedWithCompiler
    ? `Stage: ${execCheck.stage} | Success: ${execCheck.success} | ExitCode: ${execCheck.exitCode} | TimedOut: ${execCheck.timedOut}\nStdout:\n${execCheck.stdout || '(empty)'}\nStderr:\n${execCheck.stderr || '(none)'}`
    : `Compiler unavailable on host (${execCheck.stderr}). Perform static inspection and note that runtime verification was not executed.`;

  const aiDiagnosis = await callJsonModel<{
    hasErrors: boolean;
    summary: string;
    issues: DebugResult['issues'];
    correctedCode: string;
    fixExplanation: string;
  }>({
    systemInstruction: `You are CodeLoop's AI Code Debugger.
Analyze the code with the ACTUAL compiler/runtime output provided.
Detect syntax, logic, runtime, loop, array-bounds, uninitialized variable, null, type, and operator bugs.
Rules:
- Be concise and direct.
- Never claim code is error-free if compiler/runtime failed or timed out.
- Return raw source code (no markdown fences) in correctedCode.`,
    prompt: `Language: ${params.language}
Stdin: ${params.stdin || '(none)'}

COMPILER RESULT:
${compilerSummary}

SOURCE CODE:
${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: ['hasErrors', 'summary', 'issues', 'correctedCode', 'fixExplanation'],
      properties: {
        hasErrors: { type: Type.BOOLEAN },
        summary: { type: Type.STRING },
        issues: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['errorType', 'location', 'reason', 'whyItHappened', 'suggestedCorrection'],
            properties: {
              errorType: { type: Type.STRING },
              location: { type: Type.STRING },
              reason: { type: Type.STRING },
              whyItHappened: { type: Type.STRING },
              suggestedCorrection: { type: Type.STRING },
            },
          },
        },
        correctedCode: { type: Type.STRING },
        fixExplanation: { type: Type.STRING },
      },
    },
  });

  const finalHasErrors = !execCheck.success && verifiedWithCompiler ? true : aiDiagnosis.hasErrors;

  const result: DebugResult = {
    verifiedWithCompiler,
    compilerStatus: !verifiedWithCompiler
      ? 'Static analysis only (runtime unavailable)'
      : execCheck.success
        ? `Compiled & executed cleanly (${execCheck.executionTimeMs}ms)`
        : execCheck.timedOut
          ? 'Execution timed out (possible infinite loop)'
          : `Failed at ${execCheck.stage} stage (exit code ${execCheck.exitCode ?? 'N/A'})`,
    hasErrors: finalHasErrors,
    summary: aiDiagnosis.summary,
    issues: aiDiagnosis.issues,
    correctedCode: aiDiagnosis.correctedCode || params.code,
    fixExplanation: aiDiagnosis.fixExplanation,
  };

  writeCache(cacheKey, result);
  return result;
}

export async function generateTestCasesWithAi(params: {
  code: string;
  language: SupportedLanguage;
  problemStatement?: string;
}): Promise<TestCaseItem[]> {
  const result = await callJsonModel<{
    testCases: {
      name: string;
      category: 'Basic' | 'Normal' | 'Boundary' | 'Edge' | 'Invalid';
      input: string;
      expectedOutput: string;
      explanation: string;
    }[];
  }>({
    cacheKey: getCacheKey('tests', params),
    systemInstruction: `You are CodeLoop's AI Test Case Generator.
Generate 5 concise test cases (one each for Basic, Normal, Boundary, Edge, and Invalid/Empty).
Ensure expectedOutput matches the EXACT stdout with no extra commentary.`,
    prompt: `Language: ${params.language}
${params.problemStatement ? `Problem: ${params.problemStatement}\n` : ''}
Code:
${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: ['testCases'],
      properties: {
        testCases: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['name', 'category', 'input', 'expectedOutput', 'explanation'],
            properties: {
              name: { type: Type.STRING },
              category: { type: Type.STRING, enum: ['Basic', 'Normal', 'Boundary', 'Edge', 'Invalid'] },
              input: { type: Type.STRING },
              expectedOutput: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  return result.testCases.map((tc) => ({
    id: crypto.randomUUID(),
    ...tc,
  }));
}

export async function evaluateCodeWithAi(params: {
  code: string;
  language: SupportedLanguage;
  problemStatement?: string;
  testCases?: TestCaseItem[];
}): Promise<EvaluationResult> {
  // Fast mismatch rejection
  const mismatch = detectLanguageMismatch(params.language, params.code);
  if (mismatch) {
    throw new Error(`${mismatch.message} Switch to ${mismatch.detectedLabel} before evaluating.`);
  }

  // Step 1: Ensure we have concrete test cases
  const cases =
    params.testCases && params.testCases.length > 0
      ? params.testCases
      : await generateTestCasesWithAi({
          code: params.code,
          language: params.language,
          problemStatement: params.problemStatement,
        });

  // Step 2: Compile once & execute all test cases in parallel
  const suite = await runTestSuite(params.language, params.code, cases);
  const passedCount = suite.results.filter((r) => r.passed).length;
  const failedCount = suite.results.length - passedCount;
  const passRatio = suite.results.length > 0 ? passedCount / suite.results.length : 0;

  const functionalScore = suite.compiled ? Math.round(passRatio * 40) : 0;

  const testSummaryText = suite.compiled
    ? suite.results
        .map(
          (r, i) =>
            `Test ${i + 1} [${r.category}] "${r.name}": ${r.passed ? 'PASS' : 'FAIL'} (${r.executionTimeMs}ms) | In: ${JSON.stringify(r.input)} | Exp: ${JSON.stringify(r.expectedOutput)} | Act: ${JSON.stringify(r.actualOutput)}${r.stderr ? ` | Err: ${r.stderr}` : ''}`
        )
        .join('\n')
    : `Compilation failed: ${suite.compileError}`;

  const aiReview = await callJsonModel<{
    readability: { score: number; notes: string };
    structure: { score: number; notes: string };
    maintainability: { score: number; notes: string };
    complexityEfficiency: { score: number; notes: string };
    bestPractices: { score: number; notes: string };
    functionalNotes: string;
    timeComplexity: string;
    spaceComplexity: string;
    edgeCaseSummary: string;
    performanceObservations: string[];
    codeQualityFeedback: string[];
    improvementSuggestions: string[];
  }>({
    systemInstruction: `You are CodeLoop's objective Code Evaluator.
Score honestly and concisely based on actual code and real execution results:
- readability: 0-15, structure: 0-15, maintainability: 0-10, complexityEfficiency: 0-10, bestPractices: 0-10.
Keep notes brief (1 sentence each). Never inflate scores when code fails compilation or tests.`,
    prompt: `Language: ${params.language}
${params.problemStatement ? `Goal: ${params.problemStatement}\n` : ''}
Functional Test Score: ${functionalScore}/40 (${passedCount}/${suite.results.length} passed)

RESULTS:
${testSummaryText}

CODE:
${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: [
        'readability',
        'structure',
        'maintainability',
        'complexityEfficiency',
        'bestPractices',
        'functionalNotes',
        'timeComplexity',
        'spaceComplexity',
        'edgeCaseSummary',
        'performanceObservations',
        'codeQualityFeedback',
        'improvementSuggestions',
      ],
      properties: {
        readability: {
          type: Type.OBJECT,
          required: ['score', 'notes'],
          properties: { score: { type: Type.INTEGER }, notes: { type: Type.STRING } },
        },
        structure: {
          type: Type.OBJECT,
          required: ['score', 'notes'],
          properties: { score: { type: Type.INTEGER }, notes: { type: Type.STRING } },
        },
        maintainability: {
          type: Type.OBJECT,
          required: ['score', 'notes'],
          properties: { score: { type: Type.INTEGER }, notes: { type: Type.STRING } },
        },
        complexityEfficiency: {
          type: Type.OBJECT,
          required: ['score', 'notes'],
          properties: { score: { type: Type.INTEGER }, notes: { type: Type.STRING } },
        },
        bestPractices: {
          type: Type.OBJECT,
          required: ['score', 'notes'],
          properties: { score: { type: Type.INTEGER }, notes: { type: Type.STRING } },
        },
        functionalNotes: { type: Type.STRING },
        timeComplexity: { type: Type.STRING },
        spaceComplexity: { type: Type.STRING },
        edgeCaseSummary: { type: Type.STRING },
        performanceObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
        codeQualityFeedback: { type: Type.ARRAY, items: { type: Type.STRING } },
        improvementSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  });

  const clamp = (val: number, max: number) => Math.max(0, Math.min(max, Math.round(val)));
  const rScore = clamp(aiReview.readability.score, 15);
  const sScore = clamp(aiReview.structure.score, 15);
  const mScore = clamp(aiReview.maintainability.score, 10);
  const cScore = clamp(aiReview.complexityEfficiency.score, 10);
  const bScore = clamp(aiReview.bestPractices.score, 10);

  const totalScore = functionalScore + rScore + sScore + mScore + cScore + bScore;
  const verdict =
    !suite.compiled
      ? 'Compilation Failed'
      : totalScore >= 85
        ? 'Production-Ready'
        : totalScore >= 70
          ? 'Strong Solution'
          : totalScore >= 50
            ? 'Needs Refinement'
            : 'Critical Gaps Detected';

  return {
    totalScore,
    verdict,
    breakdown: {
      functionalCorrectness: { score: functionalScore, max: 40, notes: aiReview.functionalNotes },
      readability: { score: rScore, max: 15, notes: aiReview.readability.notes },
      structure: { score: sScore, max: 15, notes: aiReview.structure.notes },
      maintainability: { score: mScore, max: 10, notes: aiReview.maintainability.notes },
      complexityEfficiency: { score: cScore, max: 10, notes: aiReview.complexityEfficiency.notes },
      bestPractices: { score: bScore, max: 10, notes: aiReview.bestPractices.notes },
    },
    timeComplexity: aiReview.timeComplexity,
    spaceComplexity: aiReview.spaceComplexity,
    testResults: suite.results,
    passedCount,
    failedCount,
    edgeCaseSummary: aiReview.edgeCaseSummary,
    performanceObservations: aiReview.performanceObservations,
    codeQualityFeedback: aiReview.codeQualityFeedback,
    improvementSuggestions: aiReview.improvementSuggestions,
  };
}

export async function optimizeCodeWithAi(params: {
  code: string;
  language: SupportedLanguage;
}): Promise<OptimizationResult> {
  return callJsonModel<OptimizationResult>({
    cacheKey: getCacheKey('optimize', params),
    systemInstruction: `You are CodeLoop's AI Code Optimizer.
Improve algorithmic efficiency, memory usage, and readability in ${params.language} while preserving exact I/O behavior.
Return raw code (no markdown fences) in optimizedCode and keep explanations concise.`,
    prompt: `Optimize this ${params.language} code:\n\n${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: ['summary', 'originalComplexity', 'optimizedComplexity', 'improvements', 'optimizedCode', 'whyBetter'],
      properties: {
        summary: { type: Type.STRING },
        originalComplexity: {
          type: Type.OBJECT,
          required: ['time', 'space'],
          properties: { time: { type: Type.STRING }, space: { type: Type.STRING } },
        },
        optimizedComplexity: {
          type: Type.OBJECT,
          required: ['time', 'space'],
          properties: { time: { type: Type.STRING }, space: { type: Type.STRING } },
        },
        improvements: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            required: ['category', 'detail'],
            properties: {
              category: { type: Type.STRING },
              detail: { type: Type.STRING },
            },
          },
        },
        optimizedCode: { type: Type.STRING },
        whyBetter: { type: Type.STRING },
      },
    },
  });
}

export async function analyzeComplexityWithAi(params: {
  code: string;
  language: SupportedLanguage;
}): Promise<ComplexityResult> {
  return callJsonModel<ComplexityResult>({
    cacheKey: getCacheKey('complexity', params),
    systemInstruction: `You are CodeLoop's Time & Space Complexity Analyzer.
Provide concise Big-O time & space complexity with best/average/worst cases and a clear estimateDisclaimer when dynamic inputs prevent formal proof.`,
    prompt: `Analyze complexity of this ${params.language} program:\n\n${params.code}`,
    schema: {
      type: Type.OBJECT,
      required: [
        'isEstimate',
        'estimateDisclaimer',
        'timeComplexity',
        'spaceComplexity',
        'bestCase',
        'averageCase',
        'worstCase',
        'detailedBreakdown',
        'bottlenecks',
      ],
      properties: {
        isEstimate: { type: Type.BOOLEAN },
        estimateDisclaimer: { type: Type.STRING },
        timeComplexity: { type: Type.STRING },
        spaceComplexity: { type: Type.STRING },
        bestCase: {
          type: Type.OBJECT,
          required: ['complexity', 'explanation'],
          properties: { complexity: { type: Type.STRING }, explanation: { type: Type.STRING } },
        },
        averageCase: {
          type: Type.OBJECT,
          required: ['complexity', 'explanation'],
          properties: { complexity: { type: Type.STRING }, explanation: { type: Type.STRING } },
        },
        worstCase: {
          type: Type.OBJECT,
          required: ['complexity', 'explanation'],
          properties: { complexity: { type: Type.STRING }, explanation: { type: Type.STRING } },
        },
        detailedBreakdown: { type: Type.STRING },
        bottlenecks: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  });
}

export async function chatWithAiMentor(params: {
  history: { role: 'user' | 'assistant'; content: string }[];
  message: string;
  contextCode?: string;
  contextLanguage?: string;
}): Promise<string> {
  const ai = getAiClient();
  const formattedHistory = params.history.slice(-10).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const userPrompt = params.contextCode
    ? `${params.message}\n\n[Active Code (${params.contextLanguage || 'code'})]:\n\`\`\`${params.contextLanguage || ''}\n${params.contextCode.slice(0, 3500)}\n\`\`\``
    : params.message;

  let lastErr: unknown;
  for (const cfg of MODEL_ATTEMPTS) {
    for (let retry = 0; retry < 2; retry++) {
      try {
        const response = await ai.models.generateContent({
          model: cfg.model,
          contents: [
            ...formattedHistory,
            { role: 'user', parts: [{ text: userPrompt }] },
          ],
          config: {
            systemInstruction: `You are CodeLoop Mentor, a concise and practical CS tutor. Answer directly, keep explanations crisp, and wrap code in fenced blocks with language tags.`,
            thinkingConfig: {
              thinkingLevel: cfg.thinkingLevel,
            },
          },
        });
        return (response.text ?? 'I could not generate a reply right now. Please try again.').trim();
      } catch (err) {
        lastErr = err;
        if (retry === 0 && isTransientAiError(err)) {
          await sleep(700);
          continue;
        }
        break;
      }
    }
  }
  throw lastErr;
}
