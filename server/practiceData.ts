import type { PracticeChallenge, PracticeQuiz } from '../src/types.ts';
import { CHALLENGES_LEVELS_1_TO_3 } from './practiceLevels1to3.ts';
import { CHALLENGES_LEVELS_4_TO_5 } from './practiceLevels4to5.ts';

export const PRACTICE_CHALLENGES: PracticeChallenge[] = [
  ...CHALLENGES_LEVELS_1_TO_3,
  ...CHALLENGES_LEVELS_4_TO_5,
];

export const PRACTICE_QUIZZES: PracticeQuiz[] = [
  {
    id: 'quiz-level1-foundations',
    level: 1,
    levelName: 'Foundations',
    title: 'Level 1: Programming Fundamentals & Loops',
    difficulty: 'Beginner',
    topic: 'Control Flow & Complexity Basics',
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
        question: 'Why should a running maximum variable be initialized to arr[0] rather than 0?',
        options: [
          'Arrays cannot hold zeros',
          'Initializing to 0 gives the wrong answer when all elements are negative',
          'It saves memory',
          'Compilers reject initializing integers to 0',
        ],
        correctIndex: 1,
        explanation: 'If every element in the array is negative (e.g. -10, -3), starting max at 0 would falsely return 0.',
      },
      {
        id: 'q3',
        question: 'How many divisors do you need to test in the worst case to check if N is prime?',
        options: ['Up to N - 1', 'Up to N / 2', 'Up to sqrt(N)', 'Up to log2(N)'],
        correctIndex: 2,
        explanation: 'If N has a factor greater than sqrt(N), its paired factor must be <= sqrt(N), so testing up to sqrt(N) suffices.',
      },
    ],
  },
  {
    id: 'quiz-level2-strings',
    level: 2,
    levelName: 'Strings & Logic',
    title: 'Level 2: Strings, Frequency & Iteration',
    difficulty: 'Beginner',
    topic: 'Strings & Two Pointers',
    questions: [
      {
        id: 'q2_1',
        question: 'What is the space complexity of checking if two lowercase strings are anagrams using a 26-element array?',
        options: ['O(N)', 'O(N log N)', 'O(1)', 'O(N^2)'],
        correctIndex: 2,
        explanation: 'A fixed-size array of 26 integers uses constant O(1) auxiliary space regardless of string length N.',
      },
      {
        id: 'q2_2',
        question: 'Why does naive recursive Fibonacci fib(n) = fib(n-1) + fib(n-2) become slow around n = 45?',
        options: [
          'It runs in exponential O(2^N) time due to repeated subproblems',
          'Recursion cannot add integers',
          'It uses O(N^2) heap memory',
          'It overflows 64-bit integers at n = 20',
        ],
        correctIndex: 0,
        explanation: 'Without memoization or bottom-up iteration, the recursion tree recomputes the same Fibonacci numbers exponentially many times.',
      },
      {
        id: 'q2_3',
        question: 'What is the time complexity of checking a palindrome with two pointers from left and right?',
        options: ['O(log N)', 'O(N)', 'O(N log N)', 'O(N^2)'],
        correctIndex: 1,
        explanation: 'Each character is visited at most once as the two pointers move inward, giving O(N) time and O(1) extra space.',
      },
    ],
  },
  {
    id: 'quiz-c-pointers-memory',
    level: 3,
    levelName: 'Data Structures',
    title: 'Level 3: Stacks, Hash Maps & C Memory',
    difficulty: 'Intermediate',
    topic: 'Data Structures & Systems',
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
        question: 'Which data structure provides O(1) average-case lookup for solving Two Sum in linear time?',
        options: ['Singly Linked List', 'Binary Search Tree', 'Hash Map', 'Min Heap'],
        correctIndex: 2,
        explanation: 'Hash maps allow checking whether target - A[i] has already been seen in O(1) expected time.',
      },
    ],
  },
  {
    id: 'quiz-level4-algorithms',
    level: 4,
    levelName: 'Algorithms & DP',
    title: 'Level 4: Sliding Window, Sorting & 1D DP',
    difficulty: 'Intermediate',
    topic: 'Algorithms & Optimization',
    questions: [
      {
        id: 'q4_1',
        question: 'What is the time complexity of the nested loop below?',
        codeSnippet: 'for (int i = 1; i < n; i *= 2) {\n  for (int j = 0; j < n; j++) {\n    count++;\n  }\n}',
        options: ['O(N)', 'O(N log N)', 'O(N^2)', 'O(log N)'],
        correctIndex: 1,
        explanation: 'The outer loop doubles i each iteration (O(log N) iterations), and the inner loop executes N times each time, totaling O(N log N).',
      },
      {
        id: 'q4_2',
        question: 'What is the key first step before merging overlapping intervals greedily in a single pass?',
        options: [
          'Sort intervals by their length',
          'Sort intervals by their starting coordinate',
          'Reverse the array',
          'Store intervals in a stack',
        ],
        correctIndex: 1,
        explanation: 'Sorting by start coordinate guarantees that all overlapping intervals appear consecutively.',
      },
      {
        id: 'q4_3',
        question: 'What are the two defining properties of a problem solvable by Dynamic Programming?',
        options: [
          'Sorted input and constant memory',
          'Optimal substructure and overlapping subproblems',
          'Divide-and-conquer and disjoint subproblems',
          'Bipartite graph structure and greedy choice',
        ],
        correctIndex: 1,
        explanation: 'DP avoids redundant recomputation when subproblems overlap and optimal solutions build from optimal sub-solutions.',
      },
    ],
  },
  {
    id: 'quiz-dsa-advanced',
    level: 5,
    levelName: 'Mastery & Interviews',
    title: 'Level 5: Graphs, Trees & Advanced DP',
    difficulty: 'Advanced',
    topic: 'Interview Mastery',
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
        question: 'Which traversal finds the shortest path in an unweighted graph in O(V + E) time?',
        options: ['Depth-First Search (DFS)', 'Breadth-First Search (BFS)', 'In-order Traversal', 'Topological Sort'],
        correctIndex: 1,
        explanation: 'BFS visits nodes layer by layer in increasing order of edge distance from the source.',
      },
      {
        id: 'q9',
        question: 'What is the optimal time complexity of computing the Longest Increasing Subsequence (LIS) length?',
        options: ['O(N)', 'O(N log N)', 'O(N^2)', 'O(2^N)'],
        correctIndex: 1,
        explanation: 'Maintaining minimal subsequence tails with binary search (lower_bound) computes LIS length in O(N log N).',
      },
    ],
  },
];
