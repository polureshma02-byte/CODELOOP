import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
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

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Set it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callJsonModel<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: Record<string, unknown>;
  thinkingLevel?: ThinkingLevel;
}): Promise<T> {
  const ai = getAiClient();
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: params.schema,
          thinkingConfig: {
            thinkingLevel: params.thinkingLevel ?? ThinkingLevel.LOW,
          },
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('AI returned an empty response.');
      }
      return JSON.parse(text) as T;
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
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
    systemInstruction: `You are CodeLoop, an expert programming mentor for undergraduate computer science students.
Generate clean, complete, directly compilable and runnable ${langLabel} source code tailored to the ${params.difficulty} difficulty level.
Rules:
- For Java, the public class MUST be named Main.
- For JavaScript (Node.js), read standard input with fs.readFileSync(0, 'utf8') when input is needed, and handle empty input gracefully.
- Do not include markdown code fences inside the code field.
- Always provide realistic sampleInput and expectedOutput matching the exact stdout of the code.`,
    prompt: `Task: ${params.prompt}\nLanguage: ${langLabel}\nDifficulty: ${params.difficulty}`,
    schema: {
      type: Type.OBJECT,
      required: ['title', 'code', 'sampleInput', 'expectedOutput', 'notes'],
      properties: {
        title: { type: Type.STRING, description: 'Concise program title (3-7 words)' },
        code: { type: Type.STRING, description: 'Complete runnable source code with no markdown fences' },
        sampleInput: { type: Type.STRING, description: 'Sample stdin to test the program (empty string if none required)' },
        expectedOutput: { type: Type.STRING, description: 'Expected stdout for sampleInput' },
        notes: { type: Type.STRING, description: 'Brief 2-3 sentence summary of the implementation approach' },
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
  const tone = params.beginnerFriendly
    ? 'Use simple, crystal-clear everyday English suitable for a first-year CS student. Avoid unexplained jargon.'
    : 'Use precise computer science terminology appropriate for a third-year B.Tech CSE student.';

  return callJsonModel<ExplanationResult>({
    systemInstruction: `You are CodeLoop's AI Code Explainer. ${tone}
Thoroughly explain the provided ${params.language} code, emphasizing ${params.focusMode} analysis while populating every structured section accurately.`,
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
  // Always verify against the real compiler/runtime first before diagnosing!
  const execCheck = await executeCode({
    language: params.language,
    code: params.code,
    stdin: params.stdin ?? '',
  });

  const verifiedWithCompiler = execCheck.stage !== 'unavailable';
  const compilerSummary = verifiedWithCompiler
    ? `Stage: ${execCheck.stage} | Success: ${execCheck.success} | ExitCode: ${execCheck.exitCode} | TimedOut: ${execCheck.timedOut}\nStdout:\n${execCheck.stdout || '(empty)'}\nStderr:\n${execCheck.stderr || '(none)'}`
    : `Compiler unavailable on host (${execCheck.stderr}). Perform careful static inspection and clearly state that runtime verification was not executed.`;

  const aiDiagnosis = await callJsonModel<{
    hasErrors: boolean;
    summary: string;
    issues: DebugResult['issues'];
    correctedCode: string;
    fixExplanation: string;
  }>({
    systemInstruction: `You are CodeLoop's AI Code Debugger.
Analyze the code along with the ACTUAL compiler/runtime output provided.
Check for: syntax errors, logical errors, runtime errors, incorrect conditions, infinite loops, array index out-of-bounds, uninitialized variables, null pointer/reference errors, type mismatches, and incorrect operators.
CRITICAL RULES:
- Never claim code is error-free if compiler/runtime failed, timed out, or if static analysis finds bugs or unhandled edge cases.
- If the compiler was unavailable, explicitly note that static analysis alone cannot guarantee runtime correctness.
- Return raw source code (no markdown fences) in correctedCode.`,
    prompt: `Language: ${params.language}
Standard Input: ${params.stdin || '(none)'}

ACTUAL COMPILER / RUNTIME RESULT:
${compilerSummary}

SOURCE CODE:
${params.code}`,
    thinkingLevel: ThinkingLevel.MEDIUM,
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

  // Never allow claiming error-free if real compiler/runtime failed
  const finalHasErrors = !execCheck.success && verifiedWithCompiler ? true : aiDiagnosis.hasErrors;

  return {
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
    systemInstruction: `You are CodeLoop's AI Test Case Generator.
Generate 6 to 8 thorough test cases covering:
1. Basic test cases
2. Normal test cases
3. Boundary test cases
4. Edge cases
5. Invalid / unexpected input cases (or empty/zero input cases if the program reads numeric stdin).
Ensure expectedOutput matches the EXACT intended stdout for a correct solution (no extra commentary).`,
    prompt: `Language: ${params.language}
${params.problemStatement ? `Problem Description: ${params.problemStatement}\n` : ''}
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
  // Step 1: Ensure we have concrete test cases
  const cases =
    params.testCases && params.testCases.length > 0
      ? params.testCases
      : await generateTestCasesWithAi({
          code: params.code,
          language: params.language,
          problemStatement: params.problemStatement,
        });

  // Step 2: Execute every test case against the real compiler/runtime
  const suite = await runTestSuite(params.language, params.code, cases);
  const passedCount = suite.results.filter((r) => r.passed).length;
  const failedCount = suite.results.length - passedCount;
  const passRatio = suite.results.length > 0 ? passedCount / suite.results.length : 0;

  // Deterministic Functional Correctness score out of 40 based strictly on real execution
  const functionalScore = suite.compiled ? Math.round(passRatio * 40) : 0;

  const testSummaryText = suite.compiled
    ? suite.results
        .map(
          (r, i) =>
            `Test ${i + 1} [${r.category}] "${r.name}": ${r.passed ? 'PASS' : 'FAIL'} (${r.executionTimeMs}ms) | Input: ${JSON.stringify(r.input)} | Expected: ${JSON.stringify(r.expectedOutput)} | Actual: ${JSON.stringify(r.actualOutput)}${r.stderr ? ` | Stderr: ${r.stderr}` : ''}`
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
You are given source code AND real compiler/test execution results.
Score the non-functional engineering dimensions strictly and honestly based on actual code evidence:
- readability: 0 to 15
- structure: 0 to 15
- maintainability: 0 to 10
- complexityEfficiency: 0 to 10
- bestPractices: 0 to 10
Never inflate scores when code fails compilation or fails test cases.`,
    prompt: `Language: ${params.language}
${params.problemStatement ? `Goal: ${params.problemStatement}\n` : ''}
Functional Test Score Computed From Real Execution: ${functionalScore}/40 (${passedCount}/${suite.results.length} passed)

REAL EXECUTION RESULTS:
${testSummaryText}

SOURCE CODE:
${params.code}`,
    thinkingLevel: ThinkingLevel.MEDIUM,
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
    systemInstruction: `You are CodeLoop's AI Code Optimizer.
Analyze the code for algorithmic bottlenecks, redundant statements, sub-optimal data structures, memory overhead, and readability issues.
Return a clean, compilable optimized version in ${params.language} (without markdown fences) that preserves exact I/O behavior while improving time/space complexity and maintainability.`,
    prompt: `Optimize this ${params.language} code:\n\n${params.code}`,
    thinkingLevel: ThinkingLevel.MEDIUM,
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
    systemInstruction: `You are CodeLoop's Time & Space Complexity Analyzer.
Analyze Big-O time complexity, auxiliary & total space complexity, best-case, average-case, and worst-case behavior.
Always set isEstimate to true when dynamic inputs, recursion bounds, or library internals cannot be statically proved with 100% formal certainty, and include a clear, transparent estimateDisclaimer.`,
    prompt: `Analyze time and space complexity of this ${params.language} program:\n\n${params.code}`,
    thinkingLevel: ThinkingLevel.MEDIUM,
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
  const formattedHistory = params.history.slice(-12).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const userPrompt = params.contextCode
    ? `${params.message}\n\n[Active Studio Code (${params.contextLanguage || 'code'})]:\n\`\`\`${params.contextLanguage || ''}\n${params.contextCode.slice(0, 4000)}\n\`\`\``
    : params.message;

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: [
      ...formattedHistory,
      { role: 'user', parts: [{ text: userPrompt }] },
    ],
    config: {
      systemInstruction: `You are CodeLoop Mentor, a knowledgeable, encouraging senior computer science tutor helping students with programming, DSA, algorithms, debugging, syntax, and technical interview preparation.
Keep answers well-structured, concise, and practical. Wrap code examples in triple-backtick fenced blocks with the language tag (e.g. \`\`\`python).`,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  return (response.text ?? 'I could not generate a reply right now. Please try again.').trim();
}
