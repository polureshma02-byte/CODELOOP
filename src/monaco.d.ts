declare module 'monaco-editor/languages/definitions/_.contribution.js' {
  import type * as monaco from 'monaco-editor/editor/editor.api.js';

  interface ILangImpl {
    conf: monaco.languages.LanguageConfiguration;
    language: monaco.languages.IMonarchLanguage;
  }

  interface ILang extends monaco.languages.ILanguageExtensionPoint {
    loader: () => Promise<ILangImpl>;
  }

  export function registerLanguage(def: ILang): void;
}

declare module 'monaco-editor/languages/definitions/cpp/cpp.js' {
  import type * as monaco from 'monaco-editor/editor/editor.api.js';
  export const conf: monaco.languages.LanguageConfiguration;
  export const language: monaco.languages.IMonarchLanguage;
}

declare module 'monaco-editor/languages/definitions/java/java.js' {
  import type * as monaco from 'monaco-editor/editor/editor.api.js';
  export const conf: monaco.languages.LanguageConfiguration;
  export const language: monaco.languages.IMonarchLanguage;
}

declare module 'monaco-editor/languages/definitions/javascript/javascript.js' {
  import type * as monaco from 'monaco-editor/editor/editor.api.js';
  export const conf: monaco.languages.LanguageConfiguration;
  export const language: monaco.languages.IMonarchLanguage;
}

declare module 'monaco-editor/languages/definitions/python/python.js' {
  import type * as monaco from 'monaco-editor/editor/editor.api.js';
  export const conf: monaco.languages.LanguageConfiguration;
  export const language: monaco.languages.IMonarchLanguage;
}
