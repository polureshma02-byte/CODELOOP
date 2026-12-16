import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/editor/editor.api.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { installIframeClipboardGuard } from './clipboard';

installIframeClipboardGuard();

// Core editor widgets, commands, and essential features (bundled same-origin, zero CDN script errors)
import 'monaco-editor/editor/browser/coreCommands.js';
import 'monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget.js';
import 'monaco-editor/editor/browser/widget/diffEditor/diffEditor.contribution.js';
import 'monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching.js';
import 'monaco-editor/editor/contrib/clipboard/browser/clipboard.js';
import 'monaco-editor/editor/contrib/comment/browser/comment.js';
import 'monaco-editor/editor/contrib/contextmenu/browser/contextmenu.js';
import 'monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo.js';
import 'monaco-editor/editor/contrib/find/browser/findController.js';
import 'monaco-editor/editor/contrib/folding/browser/folding.js';
import 'monaco-editor/editor/contrib/indentation/browser/indentation.js';
import 'monaco-editor/editor/contrib/lineSelection/browser/lineSelection.js';
import 'monaco-editor/editor/contrib/linesOperations/browser/linesOperations.js';
import 'monaco-editor/editor/contrib/multicursor/browser/multicursor.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import 'monaco-editor/editor/contrib/wordHighlighter/browser/wordHighlighter.js';

// Eagerly import language grammars instead of Monaco's lazy register.js wrappers
// so switching languages never triggers runtime dynamic-import chunk fetches
import { registerLanguage } from 'monaco-editor/languages/definitions/_.contribution.js';
import * as cppDefinition from 'monaco-editor/languages/definitions/cpp/cpp.js';
import * as javaDefinition from 'monaco-editor/languages/definitions/java/java.js';
import * as javascriptDefinition from 'monaco-editor/languages/definitions/javascript/javascript.js';
import * as pythonDefinition from 'monaco-editor/languages/definitions/python/python.js';

registerLanguage({
  id: 'c',
  extensions: ['.c', '.h'],
  aliases: ['C', 'c'],
  loader: () => Promise.resolve(cppDefinition),
});

registerLanguage({
  id: 'cpp',
  extensions: ['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx'],
  aliases: ['C++', 'Cpp', 'cpp'],
  loader: () => Promise.resolve(cppDefinition),
});

registerLanguage({
  id: 'java',
  extensions: ['.java', '.jav'],
  aliases: ['Java', 'java'],
  mimetypes: ['text/x-java-source', 'text/x-java'],
  loader: () => Promise.resolve(javaDefinition),
});

registerLanguage({
  id: 'javascript',
  extensions: ['.js', '.es6', '.jsx', '.mjs', '.cjs'],
  firstLine: '^#!.*\\bnode',
  filenames: ['jakefile'],
  aliases: ['JavaScript', 'javascript', 'js'],
  mimetypes: ['text/javascript'],
  loader: () => Promise.resolve(javascriptDefinition),
});

registerLanguage({
  id: 'python',
  extensions: ['.py', '.rpy', '.pyw', '.cpy', '.gyp', '.gypi'],
  aliases: ['Python', 'py'],
  firstLine: '^#!/.*\\bpython[0-9.-]*\\b',
  loader: () => Promise.resolve(pythonDefinition),
});

if (typeof self !== 'undefined') {
  (self as unknown as { MonacoEnvironment?: { getWorker: () => Worker } }).MonacoEnvironment = {
    getWorker: () => new EditorWorker(),
  };
}

// Pre-register custom CodeLoop themes before any <Editor /> mounts
monaco.editor.defineTheme('codeloop-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#08090C',
    'editorGutter.background': '#08090C',
    'editorLineNumber.foreground': '#525866',
    'editorLineNumber.activeForeground': '#E2E8F0',
    'editor.lineHighlightBackground': '#11131A',
  },
});

monaco.editor.defineTheme('codeloop-light', {
  base: 'vs',
  inherit: true,
  rules: [],
  colors: {
    'editor.background': '#FFFFFF',
    'editorGutter.background': '#FFFFFF',
    'editorLineNumber.foreground': '#94A3B8',
    'editorLineNumber.activeForeground': '#1E293B',
    'editor.lineHighlightBackground': '#F8FAFC',
  },
});

// Configure @monaco-editor/react to use the local same-origin Monaco bundle instead of cdn.jsdelivr.net
loader.config({ monaco });

export { monaco };
