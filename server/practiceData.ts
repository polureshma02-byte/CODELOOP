import type { PracticeChallenge, PracticeQuiz } from '../src/types.ts';

export const PRACTICE_CHALLENGES: PracticeChallenge[] = [
  {
    id: 'sum-of-array',
    title: 'Sum & Maximum of an Array',
    difficulty: 'Beginner',
    category: 'Arrays & Loops',
    description:
      'Given an integer N followed by N space-separated integers, print the total sum and the maximum element separated by a single space.',
    inputFormat: 'Line 1: Integer N (1 <= N <= 10^5)\nLine 2: N space-separated integers',
    outputFormat: 'Two integers separated by a space: <sum> <max>',
    constraints: '1 <= N <= 100000, -10^6 <= A[i] <= 10^6',
    hints: [
      'Initialize your maximum tracker to the first element of the array (not 0), since all numbers could be negative.',
      'Use a single pass O(N) loop to compute both the running sum and maximum value simultaneously.',
    ],
    solutionExplanation:
      'Iterate once over the N numbers, adding each element to a 64-bit accumulator and updating the running maximum whenever a larger element is encountered. Time complexity is O(N) and auxiliary space is O(1) if processed on the fly.',
    starterCode: {
      python: `n = int(input())\nnums = list(map(int, input().split()))\n# Print sum and max separated by a space\n`,
      c: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    // Read n integers and print sum and max\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<long long> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    // Print sum and max separated by space\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = tokens[0];\nconst nums = tokens.slice(1, 1 + n);\n// Print sum and max separated by a space\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        // Read n integers and print sum and max\n    }\n}\n`,
    },
    solutionCode: {
      python: `n = int(input())\nnums = list(map(int, input().split()))\nprint(sum(nums), max(nums))\n`,
      c: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    long long sum = 0, mx = 0, x = 0;\n    for (int i = 0; i < n; i++) {\n        scanf("%lld", &x);\n        sum += x;\n        if (i == 0 || x > mx) mx = x;\n    }\n    printf("%lld %lld\\n", sum, mx);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    long long sum = 0, mx = 0, x = 0;\n    for (int i = 0; i < n; i++) {\n        cin >> x;\n        sum += x;\n        if (i == 0 || x > mx) mx = x;\n    }\n    cout << sum << " " << mx << "\\n";\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = tokens[0];\nconst nums = tokens.slice(1, 1 + n);\nlet sum = 0, mx = nums[0];\nfor (const v of nums) { sum += v; if (v > mx) mx = v; }\nconsole.log(sum + ' ' + mx);\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        long sum = 0, mx = Long.MIN_VALUE;\n        for (int i = 0; i < n; i++) {\n            long x = sc.nextLong();\n            sum += x;\n            if (x > mx) mx = x;\n        }\n        System.out.println(sum + " " + mx);\n    }\n}\n`,
    },
    testCases: [
      { id: 't1', name: 'Basic positive array', category: 'Basic', input: '5\n1 4 2 9 3', expectedOutput: '19 9' },
      { id: 't2', name: 'All negative numbers', category: 'Edge', input: '4\n-10 -3 -25 -7', expectedOutput: '-45 -3' },
      { id: 't3', name: 'Single element', category: 'Boundary', input: '1\n42', expectedOutput: '42 42' },
      { id: 't4', name: 'Mixed zeros and negatives', category: 'Normal', input: '5\n0 -5 10 -5 0', expectedOutput: '0 10' },
    ],
  },
  {
    id: 'valid-palindrome',
    title: 'Alphanumeric Palindrome Check',
    difficulty: 'Beginner',
    category: 'Strings & Two Pointers',
    description:
      'Given a single line string S, determine if it is a palindrome after converting all uppercase letters to lowercase and removing all non-alphanumeric characters. Print YES or NO.',
    inputFormat: 'A single line string S (may contain spaces and punctuation).',
    outputFormat: 'YES if palindrome, otherwise NO.',
    constraints: '1 <= |S| <= 10^5',
    hints: [
      'Use two pointers starting at the left and right ends of the string.',
      'Skip non-alphanumeric characters and compare lowercase forms until the pointers meet.',
    ],
    solutionExplanation:
      'Filtering non-alphanumeric characters and comparing from both ends runs in O(N) time and O(1) extra space with the two-pointer approach.',
    starterCode: {
      python: `s = input()\n# Print YES if s is an alphanumeric palindrome, else NO\n`,
      c: `#include <stdio.h>\n#include <ctype.h>\n#include <string.h>\n\nint main() {\n    char s[100005];\n    if (!fgets(s, sizeof(s), stdin)) return 0;\n    // Print YES or NO\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <string>\n#include <cctype>\nusing namespace std;\n\nint main() {\n    string s;\n    getline(cin, s);\n    // Print YES or NO\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trimEnd();\n// Print YES or NO\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String s = sc.nextLine();\n        // Print YES or NO\n    }\n}\n`,
    },
    solutionCode: {
      python: `s = input()\nclean = [c.lower() for c in s if c.isalnum()]\nprint("YES" if clean == clean[::-1] else "NO")\n`,
      c: `#include <stdio.h>\n#include <ctype.h>\n#include <string.h>\n\nint main() {\n    char s[100005];\n    if (!fgets(s, sizeof(s), stdin)) return 0;\n    int l = 0, r = (int)strlen(s) - 1;\n    while (l < r) {\n        while (l < r && !isalnum((unsigned char)s[l])) l++;\n        while (l < r && !isalnum((unsigned char)s[r])) r--;\n        if (tolower((unsigned char)s[l]) != tolower((unsigned char)s[r])) {\n            printf("NO\\n");\n            return 0;\n        }\n        l++; r--;\n    }\n    printf("YES\\n");\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <string>\n#include <cctype>\nusing namespace std;\n\nint main() {\n    string s;\n    getline(cin, s);\n    int l = 0, r = (int)s.size() - 1;\n    while (l < r) {\n        while (l < r && !isalnum((unsigned char)s[l])) l++;\n        while (l < r && !isalnum((unsigned char)s[r])) r--;\n        if (tolower((unsigned char)s[l]) != tolower((unsigned char)s[r])) {\n            cout << "NO\\n";\n            return 0;\n        }\n        l++; r--;\n    }\n    cout << "YES\\n";\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trimEnd();\nconst clean = s.toLowerCase().replace(/[^a-z0-9]/g, '');\nconst rev = clean.split('').reverse().join('');\nconsole.log(clean === rev ? 'YES' : 'NO');\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String s = sc.nextLine().toLowerCase().replaceAll("[^a-z0-9]", "");\n        String rev = new StringBuilder(s).reverse().toString();\n        System.out.println(s.equals(rev) ? "YES" : "NO");\n    }\n}\n`,
    },
    testCases: [
      { id: 'p1', name: 'Classic phrase', category: 'Basic', input: 'A man, a plan, a canal: Panama', expectedOutput: 'YES' },
      { id: 'p2', name: 'Non-palindrome', category: 'Normal', input: 'race a car', expectedOutput: 'NO' },
      { id: 'p3', name: 'Single character', category: 'Boundary', input: 'Z', expectedOutput: 'YES' },
      { id: 'p4', name: 'Punctuation only', category: 'Edge', input: '!!!', expectedOutput: 'YES' },
    ],
  },
  {
    id: 'balanced-parentheses',
    title: 'Balanced Brackets Validator',
    difficulty: 'Intermediate',
    category: 'Stacks & DSA',
    description:
      'Given a string containing only the bracket characters (), {}, and [], determine if the input string is validly balanced. Print VALID or INVALID.',
    inputFormat: 'Single line string S consisting of (), {}, []',
    outputFormat: 'VALID or INVALID',
    constraints: '1 <= |S| <= 10^5',
    hints: [
      'Push opening brackets onto a stack.',
      'Whenever you encounter a closing bracket, check that the stack is non-empty and its top matches the opening pair.',
      'At the end of the string, the stack must be completely empty.',
    ],
    solutionExplanation:
      'A LIFO stack mirrors nested scope structure in O(N) time and O(N) worst-case space.',
    starterCode: {
      python: `s = input().strip()\n# Use a stack to check if brackets are balanced\n`,
      c: `#include <stdio.h>\n#include <string.h>\n\nint main() {\n    char s[100005];\n    if (scanf("%100000s", s) != 1) return 0;\n    // Print VALID or INVALID\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <stack>\n#include <string>\nusing namespace std;\n\nint main() {\n    string s;\n    cin >> s;\n    // Print VALID or INVALID\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trim();\n// Print VALID or INVALID\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String s = sc.next();\n        // Print VALID or INVALID\n    }\n}\n`,
    },
    solutionCode: {
      python: `s = input().strip()\npairs = {')': '(', ']': '[', '}': '{'}\nstack = []\nok = True\nfor ch in s:\n    if ch in '([{':\n        stack.append(ch)\n    elif not stack or stack[-1] != pairs.get(ch):\n        ok = False\n        break\n    else:\n        stack.pop()\nprint("VALID" if ok and not stack else "INVALID")\n`,
      c: `#include <stdio.h>\n#include <string.h>\n\nint main() {\n    char s[100005], st[100005];\n    if (scanf("%100000s", s) != 1) return 0;\n    int top = 0, ok = 1;\n    for (int i = 0; s[i]; i++) {\n        char c = s[i];\n        if (c == '(' || c == '[' || c == '{') st[top++] = c;\n        else {\n            if (top == 0) { ok = 0; break; }\n            char t = st[--top];\n            if ((c == ')' && t != '(') || (c == ']' && t != '[') || (c == '}' && t != '{')) { ok = 0; break; }\n        }\n    }\n    printf("%s\\n", (ok && top == 0) ? "VALID" : "INVALID");\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <stack>\n#include <string>\nusing namespace std;\n\nint main() {\n    string s;\n    cin >> s;\n    stack<char> st;\n    bool ok = true;\n    for (char c : s) {\n        if (c == '(' || c == '[' || c == '{') st.push(c);\n        else {\n            if (st.empty()) { ok = false; break; }\n            char t = st.top(); st.pop();\n            if ((c == ')' && t != '(') || (c == ']' && t != '[') || (c == '}' && t != '{')) { ok = false; break; }\n        }\n    }\n    cout << (ok && st.empty() ? "VALID" : "INVALID") << "\\n";\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trim();\nconst map = { ')': '(', ']': '[', '}': '{' };\nconst st = [];\nlet ok = true;\nfor (const ch of s) {\n  if (ch === '(' || ch === '[' || ch === '{') st.push(ch);\n  else if (!st.length || st.pop() !== map[ch]) { ok = false; break; }\n}\nconsole.log(ok && st.length === 0 ? 'VALID' : 'INVALID');\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String s = sc.next();\n        Deque<Character> st = new ArrayDeque<>();\n        boolean ok = true;\n        for (char c : s.toCharArray()) {\n            if (c == '(' || c == '[' || c == '{') st.push(c);\n            else if (st.isEmpty()) { ok = false; break; }\n            else {\n                char t = st.pop();\n                if ((c == ')' && t != '(') || (c == ']' && t != '[') || (c == '}' && t != '{')) { ok = false; break; }\n            }\n        }\n        System.out.println(ok && st.isEmpty() ? "VALID" : "INVALID");\n    }\n}\n`,
    },
    testCases: [
      { id: 'b1', name: 'Nested valid', category: 'Basic', input: '{[()]}', expectedOutput: 'VALID' },
      { id: 'b2', name: 'Mismatched order', category: 'Normal', input: '([)]', expectedOutput: 'INVALID' },
      { id: 'b3', name: 'Unclosed opening', category: 'Edge', input: '(((', expectedOutput: 'INVALID' },
      { id: 'b4', name: 'Sequential pairs', category: 'Normal', input: '()[]{}', expectedOutput: 'VALID' },
    ],
  },
  {
    id: 'kadane-max-subarray',
    title: 'Maximum Contiguous Subarray Sum',
    difficulty: 'Intermediate',
    category: 'Dynamic Programming',
    description:
      'Given an array of N integers (which may include negative values), find the largest possible sum of any non-empty contiguous subarray.',
    inputFormat: 'Line 1: Integer N\nLine 2: N space-separated integers',
    outputFormat: 'Single integer representing the maximum contiguous subarray sum.',
    constraints: '1 <= N <= 10^5, -10^6 <= A[i] <= 10^6',
    hints: [
      'Use Kadane’s algorithm: at each index i, decide whether to extend the current subarray or start fresh at A[i].',
      'Track both currentMax and globalMax initialized to A[0].',
    ],
    solutionExplanation:
      'Kadane’s algorithm achieves O(N) time and O(1) space by maintaining the best subarray ending at the current element: current = max(A[i], current + A[i]).',
    starterCode: {
      python: `n = int(input())\nnums = list(map(int, input().split()))\n# Implement Kadane's algorithm\n`,
      c: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    // Implement Kadane's algorithm\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<long long> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    // Implement Kadane's algorithm\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst nums = tokens.slice(1, 1 + tokens[0]);\n// Implement Kadane's algorithm\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        // Implement Kadane's algorithm\n    }\n}\n`,
    },
    solutionCode: {
      python: `n = int(input())\nnums = list(map(int, input().split()))\ncur = best = nums[0]\nfor x in nums[1:]:\n    cur = max(x, cur + x)\n    best = max(best, cur)\nprint(best)\n`,
      c: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    long long x, cur = 0, best = 0;\n    for (int i = 0; i < n; i++) {\n        scanf("%lld", &x);\n        if (i == 0) { cur = best = x; }\n        else {\n            cur = (x > cur + x) ? x : (cur + x);\n            if (cur > best) best = cur;\n        }\n    }\n    printf("%lld\\n", best);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    long long x, cur = 0, best = 0;\n    for (int i = 0; i < n; i++) {\n        cin >> x;\n        if (i == 0) cur = best = x;\n        else {\n            cur = max(x, cur + x);\n            best = max(best, cur);\n        }\n    }\n    cout << best << "\\n";\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst nums = tokens.slice(1, 1 + tokens[0]);\nlet cur = nums[0], best = nums[0];\nfor (let i = 1; i < nums.length; i++) {\n  cur = Math.max(nums[i], cur + nums[i]);\n  best = Math.max(best, cur);\n}\nconsole.log(best);\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        long cur = sc.nextLong(), best = cur;\n        for (int i = 1; i < n; i++) {\n            long x = sc.nextLong();\n            cur = Math.max(x, cur + x);\n            best = Math.max(best, cur);\n        }\n        System.out.println(best);\n    }\n}\n`,
    },
    testCases: [
      { id: 'k1', name: 'Classic mixed array', category: 'Basic', input: '9\n-2 1 -3 4 -1 2 1 -5 4', expectedOutput: '6' },
      { id: 'k2', name: 'All negative elements', category: 'Edge', input: '4\n-8 -3 -6 -2', expectedOutput: '-2' },
      { id: 'k3', name: 'Single element', category: 'Boundary', input: '1\n7', expectedOutput: '7' },
      { id: 'k4', name: 'All positive elements', category: 'Normal', input: '5\n1 2 3 4 5', expectedOutput: '15' },
    ],
  },
  {
    id: 'longest-increasing-subseq',
    title: 'Longest Increasing Subsequence Length',
    difficulty: 'Advanced',
    category: 'Dynamic Programming & Binary Search',
    description:
      'Given an array of N integers, compute the length of the longest strictly increasing subsequence (LIS).',
    inputFormat: 'Line 1: Integer N\nLine 2: N space-separated integers',
    outputFormat: 'Single integer — length of the longest strictly increasing subsequence.',
    constraints: '1 <= N <= 50000, -10^9 <= A[i] <= 10^9',
    hints: [
      'A classic O(N^2) DP works for small inputs, while patience sorting with binary search (lower_bound) runs in O(N log N).',
      'Maintain an array tails where tails[k] holds the smallest possible tail of an increasing subsequence of length k + 1.',
    ],
    solutionExplanation:
      'Maintaining the minimal tail element for every subsequence length allows binary searching the replacement index in O(log N) per element, yielding O(N log N) overall time and O(N) space.',
    starterCode: {
      python: `import bisect\n\nn = int(input())\nnums = list(map(int, input().split()))\n# Compute length of LIS\n`,
      c: `#include <stdio.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    // Compute length of LIS\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<int> a(n);\n    for (int i = 0; i < n; i++) cin >> a[i];\n    // Compute length of LIS\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst nums = tokens.slice(1, 1 + tokens[0]);\n// Compute length of LIS\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        // Compute length of LIS\n    }\n}\n`,
    },
    solutionCode: {
      python: `import bisect\n\nn = int(input())\nnums = list(map(int, input().split()))\ntails = []\nfor x in nums:\n    idx = bisect.bisect_left(tails, x)\n    if idx == len(tails):\n        tails.append(x)\n    else:\n        tails[idx] = x\nprint(len(tails))\n`,
      c: `#include <stdio.h>\n#include <stdlib.h>\n\nint main() {\n    int n;\n    if (scanf("%d", &n) != 1) return 0;\n    int *tails = (int*)malloc(sizeof(int) * n);\n    int len = 0, x = 0;\n    for (int i = 0; i < n; i++) {\n        scanf("%d", &x);\n        int l = 0, r = len;\n        while (l < r) {\n            int mid = l + (r - l) / 2;\n            if (tails[mid] < x) l = mid + 1;\n            else r = mid;\n        }\n        tails[l] = x;\n        if (l == len) len++;\n    }\n    printf("%d\\n", len);\n    free(tails);\n    return 0;\n}\n`,
      cpp: `#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\nint main() {\n    int n;\n    if (!(cin >> n)) return 0;\n    vector<int> tails;\n    for (int i = 0; i < n; i++) {\n        int x; cin >> x;\n        auto it = lower_bound(tails.begin(), tails.end(), x);\n        if (it == tails.end()) tails.push_back(x);\n        else *it = x;\n    }\n    cout << tails.size() << "\\n";\n    return 0;\n}\n`,
      javascript: `const fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst nums = tokens.slice(1, 1 + tokens[0]);\nconst tails = [];\nfor (const x of nums) {\n  let l = 0, r = tails.length;\n  while (l < r) {\n    const m = (l + r) >> 1;\n    if (tails[m] < x) l = m + 1; else r = m;\n  }\n  tails[l] = x;\n}\nconsole.log(tails.length);\n`,
      java: `import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        int n = sc.nextInt();\n        int[] tails = new int[n];\n        int len = 0;\n        for (int i = 0; i < n; i++) {\n            int x = sc.nextInt();\n            int idx = Arrays.binarySearch(tails, 0, len, x);\n            if (idx < 0) idx = -(idx + 1);\n            tails[idx] = x;\n            if (idx == len) len++;\n        }\n        System.out.println(len);\n    }\n}\n`,
    },
    testCases: [
      { id: 'l1', name: 'Standard LIS', category: 'Basic', input: '8\n10 9 2 5 3 7 101 18', expectedOutput: '4' },
      { id: 'l2', name: 'Strictly decreasing', category: 'Edge', input: '5\n9 7 5 3 1', expectedOutput: '1' },
      { id: 'l3', name: 'All equal values', category: 'Boundary', input: '4\n5 5 5 5', expectedOutput: '1' },
      { id: 'l4', name: 'Mixed with duplicates', category: 'Normal', input: '6\n0 1 0 3 2 3', expectedOutput: '4' },
    ],
  },
];

export const PRACTICE_QUIZZES: PracticeQuiz[] = [
  {
    id: 'quiz-complexity-basics',
    title: 'Big-O & Asymptotic Complexity',
    difficulty: 'Beginner',
    topic: 'Algorithms & Complexity',
    questions: [
      {
        id: 'q1',
        question: 'What is the worst-case time complexity of binary search on a sorted array of N elements?',
        options: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'],
        correctIndex: 1,
        explanation: 'Binary search halves the remaining search interval on every comparison, taking at most floor(log2 N) + 1 steps.',
      },
      {
        id: 'q2',
        question: 'What is the time complexity of the nested loop below?',
        codeSnippet: 'for (int i = 1; i < n; i *= 2) {\n  for (int j = 0; j < n; j++) {\n    count++;\n  }\n}',
        options: ['O(N)', 'O(N log N)', 'O(N^2)', 'O(log N)'],
        correctIndex: 1,
        explanation: 'The outer loop doubles i each iteration (O(log N) iterations), and the inner loop executes N times for each outer iteration, totaling O(N log N).',
      },
      {
        id: 'q3',
        question: 'Which data structure provides O(1) average-case lookup by key?',
        options: ['Singly Linked List', 'Binary Search Tree', 'Hash Table', 'Min Heap'],
        correctIndex: 2,
        explanation: 'Hash tables map keys directly to bucket indices via a hash function, giving O(1) expected lookup time.',
      },
    ],
  },
  {
    id: 'quiz-c-pointers-memory',
    title: 'C/C++ Memory, Pointers & Debugging',
    difficulty: 'Intermediate',
    topic: 'Systems Programming',
    questions: [
      {
        id: 'q4',
        question: 'What bug exists in the following C snippet?',
        codeSnippet: 'int arr[5] = {1, 2, 3, 4, 5};\nfor (int i = 0; i <= 5; i++) {\n  printf("%d\\n", arr[i]);\n}',
        options: [
          'Syntax error in array initialization',
          'Off-by-one out-of-bounds array access at index 5',
          'Infinite loop due to missing increment',
          'Memory leak from dynamic allocation',
        ],
        correctIndex: 1,
        explanation: 'Valid indices for arr[5] are 0 through 4. Accessing arr[5] invokes undefined behavior via out-of-bounds read.',
      },
      {
        id: 'q5',
        question: 'Why does mid = left + (right - left) / 2 outperform mid = (left + right) / 2 in C/C++?',
        options: [
          'It runs in fewer CPU cycles',
          'It avoids signed 32-bit integer overflow when left + right exceeds INT_MAX',
          'It works on unsorted arrays',
          'It automatically rounds up instead of down',
        ],
        correctIndex: 1,
        explanation: 'Adding two large signed integers can overflow INT_MAX; subtracting left from right first keeps intermediate values in range.',
      },
      {
        id: 'q6',
        question: 'What happens when a C function returns a pointer to a local stack variable?',
        options: [
          'The variable is promoted to heap memory automatically',
          'It creates a dangling pointer leading to undefined behavior',
          'The compiler converts it into a static variable',
          'It guarantees returning 0',
        ],
        correctIndex: 1,
        explanation: 'Local stack frames are reclaimed as soon as the function returns, leaving the returned pointer dangling.',
      },
    ],
  },
  {
    id: 'quiz-dsa-advanced',
    title: 'Graphs, Trees & Dynamic Programming',
    difficulty: 'Advanced',
    topic: 'DSA & Interviews',
    questions: [
      {
        id: 'q7',
        question: 'When does Dijkstra’s shortest-path algorithm fail to guarantee optimal distances?',
        options: [
          'When the graph is undirected',
          'When the graph contains cycles of positive weight',
          'When the graph contains negative-weight edges',
          'When the graph is disconnected',
        ],
        correctIndex: 2,
        explanation: 'Dijkstra greedily finalizes the minimum-distance unvisited node, assuming future edges cannot decrease an already finalized distance. Negative edges violate that invariant.',
      },
      {
        id: 'q8',
        question: 'What are the two defining properties of a problem solvable by Dynamic Programming?',
        options: [
          'Sorted input and constant memory',
          'Optimal substructure and overlapping subproblems',
          'Divide-and-conquer and disjoint subproblems',
          'Bipartite graph structure and greedy choice',
        ],
        correctIndex: 1,
        explanation: 'DP avoids redundant recomputation when subproblems overlap and optimal solutions can be built from optimal sub-solutions.',
      },
      {
        id: 'q9',
        question: 'Which traversal of a Binary Search Tree visits nodes in non-decreasing sorted order?',
        options: ['Pre-order', 'In-order', 'Post-order', 'Level-order'],
        correctIndex: 1,
        explanation: 'In-order traversal visits Left -> Root -> Right, matching the BST ordering invariant.',
      },
    ],
  },
];
