import type { SupportedLanguage } from '../types';

export interface LanguageMeta {
  id: SupportedLanguage;
  label: string;
  monacoId: string;
  extension: string;
  runtimeLabel: string;
  starterCode: string;
  starterStdin: string;
}

export const LANGUAGES: LanguageMeta[] = [
  {
    id: 'python',
    label: 'Python 3',
    monacoId: 'python',
    extension: 'py',
    runtimeLabel: 'Python 3 (Isolated)',
    starterStdin: '',
    starterCode: `# Hello World in Python
print("Hello, World!")
`,
  },
  {
    id: 'c',
    label: 'C (GCC)',
    monacoId: 'c',
    extension: 'c',
    runtimeLabel: 'GCC 12 (-O2 -Wall)',
    starterStdin: '',
    starterCode: `// Hello World in C
#include <stdio.h>

int main(void) {
    printf("Hello, World!\\n");
    return 0;
}
`,
  },
  {
    id: 'cpp',
    label: 'C++ 17',
    monacoId: 'cpp',
    extension: 'cpp',
    runtimeLabel: 'G++ 12 (-std=c++17)',
    starterStdin: '',
    starterCode: `// Hello World in C++
#include <iostream>
using namespace std;

int main() {
    cout << "Hello, World!" << endl;
    return 0;
}
`,
  },
  {
    id: 'javascript',
    label: 'JavaScript',
    monacoId: 'javascript',
    extension: 'js',
    runtimeLabel: 'Node.js 22',
    starterStdin: '',
    starterCode: `// Hello World in JavaScript
console.log("Hello, World!");
`,
  },
  {
    id: 'java',
    label: 'Java',
    monacoId: 'java',
    extension: 'java',
    runtimeLabel: 'OpenJDK',
    starterStdin: '',
    starterCode: `// Hello World in Java
public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, World!");
    }
}
`,
  },
];

export function getLanguageMeta(id: SupportedLanguage): LanguageMeta {
  return LANGUAGES.find((l) => l.id === id) || LANGUAGES[0];
}

export function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
