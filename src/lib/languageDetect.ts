import type { SupportedLanguage } from '../types.ts';

export const LANGUAGE_DISPLAY_NAMES: Record<SupportedLanguage, string> = {
  python: 'Python 3',
  c: 'C',
  cpp: 'C++',
  javascript: 'JavaScript',
  java: 'Java',
};

export interface LanguageMismatchInfo {
  selected: SupportedLanguage;
  detected: SupportedLanguage;
  selectedLabel: string;
  detectedLabel: string;
  message: string;
}

/**
 * Fast, deterministic heuristic detector that identifies when source code
 * clearly belongs to a different supported language than the one currently selected.
 */
export function detectLanguageMismatch(
  selected: SupportedLanguage,
  rawCode: string
): LanguageMismatchInfo | null {
  const trimmed = rawCode.trim();
  if (trimmed.length < 4) return null;
  // Strip string literals and C/Java/JS comments so text/comments don't trigger false mismatches.
  // Keep Python floor division (`a // b`) intact by only stripping `//` comments at line start or after `;`, `{`, `}`.
  const rawStripped = trimmed
    .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '""')
    .replace(/"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'/g, '""')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[;{}])\s*\/\/[^\r\n]*/gm, '$1');

  // Strip non-preprocessor `# ...` comments so Python comments never trigger C/Java/JS signals
  const code = rawStripped.replace(
    /#(?!include\b|define\b|pragma\b|ifdef\b|ifndef\b|endif\b|if\b|else\b|elif\b|undef\b)[^\r\n]*/g,
    ''
  );

  const scores: Record<SupportedLanguage, number> = {
    python: 0,
    c: 0,
    cpp: 0,
    javascript: 0,
    java: 0,
  };

  // --- Java signals ---
  if (/\bpublic\s+class\s+[A-Za-z_]\w*/.test(code)) scores.java += 8;
  if (/\bpublic\s+static\s+void\s+main\s*\(\s*String\b/.test(code)) scores.java += 9;
  if (/\bSystem\.(?:out|err)\.(?:println|print|printf)\s*\(/.test(code)) scores.java += 9;
  if (/\bimport\s+java\.[A-Za-z0-9_.*]+\s*;/.test(code)) scores.java += 8;
  if (/\bScanner\s+\w+\s*=\s*new\s+Scanner\b/.test(code)) scores.java += 7;
  if (/\b(?:ArrayList|HashMap|HashSet|BufferedReader|InputStreamReader|StringBuilder)\s*(?:<|\()/.test(code)) {
    scores.java += 5;
  }

  // --- C++ signals ---
  if (
    /#include\s*<(?:iostream|vector|string|algorithm|bits\/stdc\+\+\.h|map|set|unordered_map|unordered_set|queue|stack|cmath|iomanip|sstream|fstream|array|deque|numeric|cstdio|cstdlib)>/.test(
      code
    )
  ) {
    scores.cpp += 9;
  }
  if (/\busing\s+namespace\s+std\s*;/.test(code)) scores.cpp += 9;
  if (/\bstd::(?:cout|cin|cerr|endl|string|vector|map|set|sort|pair)\b/.test(code)) scores.cpp += 9;
  if (/\b(?:cout\s*<<|cin\s*>>)/.test(code)) scores.cpp += 8;
  if (/\b(?:vector|unordered_map|map|set|pair|queue|stack)\s*</.test(code)) scores.cpp += 5;
  if (/\bnullptr\b/.test(code)) scores.cpp += 3;

  // --- C signals ---
  if (
    /#include\s*<(?:stdio\.h|stdlib\.h|string\.h|math\.h|ctype\.h|stdbool\.h|stdint\.h|limits\.h|assert\.h)>/.test(
      code
    )
  ) {
    scores.c += 9;
  }
  if (/\b(?:printf|scanf|fprintf|fscanf|malloc|calloc|realloc|free|fgets|puts|putchar|getchar)\s*\(/.test(code)) {
    scores.c += 7;
  }
  if (/\bint\s+main\s*\(\s*void\s*\)/.test(code)) scores.c += 4;

  // Shared C/C++ structure when neither Java nor JS syntax dominates
  if (/\bint\s+main\s*\(/.test(code)) {
    scores.c += 4;
    scores.cpp += 4;
  }
  if (/#include\s*[<"][^>"]+[>"]/.test(code)) {
    scores.c += 3;
    scores.cpp += 3;
  }

  // --- JavaScript signals ---
  if (/\bconsole\.(?:log|error|warn|info|table|dir)\s*\(/.test(code)) scores.javascript += 9;
  if (/\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=/.test(code)) scores.javascript += 6;
  if (/\bfunction\s+[A-Za-z_$][\w$]*\s*\(/.test(code)) scores.javascript += 6;
  if (/=>\s*(?:\{|[\w('"\[])/.test(code)) scores.javascript += 5;
  if (/\b(?:require\s*\(\s*['"][^'"]+['"]\s*\)|fs\.readFileSync|process\.(?:stdin|stdout|argv))/.test(code)) {
    scores.javascript += 8;
  }
  if (/\b(?:document|window)\.(?:getElementById|querySelector|addEventListener)/.test(code)) {
    scores.javascript += 8;
  }
  if (/(?:===|!==)/.test(code)) scores.javascript += 5;

  // --- Python signals ---
  const hasCPreprocessor = /#include\b|#define\b/.test(code);
  const hasCurlyBlock = /\{\s*[\r\n]|\}\s*(?:else|catch|while|\r?\n|$)/.test(code);

  if (/^\s*def\s+[A-Za-z_]\w*\s*\([^)]*\)\s*(?:->\s*[^:]+)?\s*:/m.test(code)) scores.python += 9;
  if (/^\s*elif\s+.+:/m.test(code)) scores.python += 8;
  if (/^\s*from\s+[A-Za-z_][\w.]*\s+import\s+/m.test(code)) scores.python += 8;
  if (/if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(code)) scores.python += 9;
  if (!hasCurlyBlock && /^\s*(?:for|while|if|with|class|try|except|finally)\b[^\n;{}]*:\s*$/m.test(code)) {
    scores.python += 6;
  }
  // Bare print(...) without dot prefix (rules out System.out.print) and without trailing semicolon
  if (/(?:^|[^\w.])print\s*\([^\n;]+\)\s*$/m.test(code) && !/\bSystem\.out\.print/.test(code)) {
    scores.python += 6;
  }
  if (
    /^\s*import\s+[A-Za-z_][\w.]*(?:\s+as\s+\w+)?\s*$/m.test(code) &&
    !/\bimport\s+java\./.test(code) &&
    !/^\s*import\s+.+\s+from\s+['"]/.test(code)
  ) {
    scores.python += 5;
  }
  if (/\b(?:True|False|None)\b/.test(code) && !hasCPreprocessor) scores.python += 3;
  if (
    !hasCPreprocessor &&
    !hasCurlyBlock &&
    /^\s*#(?!include\b|define\b|pragma\b|ifdef\b|ifndef\b|endif\b|if\b|else\b|elif\b|undef\b)/m.test(rawStripped)
  ) {
    scores.python += 3;
  }

  // Pick strongest candidate
  const entries = (Object.entries(scores) as [SupportedLanguage, number][]).sort((a, b) => b[1] - a[1]);
  const [detected, topScore] = entries[0];
  const selectedScore = scores[selected];

  if (detected === selected) return null;

  // C programs using <stdio.h> / printf compile natively in g++, so allow C inside C++
  if (selected === 'cpp' && detected === 'c') return null;

  // Require high confidence so we never falsely block valid code
  if (topScore < 5) return null;
  if (selectedScore > 0 && topScore < selectedScore + 4) return null;

  const selectedLabel = LANGUAGE_DISPLAY_NAMES[selected];
  const detectedLabel = LANGUAGE_DISPLAY_NAMES[detected];

  return {
    selected,
    detected,
    selectedLabel,
    detectedLabel,
    message: `This is not ${selectedLabel} code — it looks like ${detectedLabel} code.`,
  };
}
