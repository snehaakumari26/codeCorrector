import React, { useEffect, useMemo, useRef } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { indentUnit } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, EditorView, keymap } from '@codemirror/view';
import type { SupportedLanguage } from '../../shared/types.js';

interface CodeEditorProps {
  code: string;
  language: SupportedLanguage;
  focusLines: number[];
  onChange: (nextCode: string) => void;
  onRunShortcut?: () => void;
}

const FILENAME_BY_LANG: Record<SupportedLanguage, string> = {
  python: 'solution.py',
  javascript: 'solution.js',
  java: 'Main.java',
  c: 'solution.c',
  cpp: 'solution.cpp',
  html: 'index.html',
  css: 'styles.css',
};

const lightEditorTheme = EditorView.theme({
  '&': {
    backgroundColor: '#FFFFFF',
    color: '#1C1917',
    fontSize: '13px',
    fontFamily: "'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  '.cm-content': {
    padding: '10px 0',
    lineHeight: '1.6',
    caretColor: '#1C1917',
  },
  '.cm-gutters': {
    backgroundColor: '#FAF9F5',
    color: '#A8A29E',
    borderRight: '1px solid #E7E5E4',
    minWidth: '3rem',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 10px 0 8px',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(245, 245, 244, 0.7)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: '#F5F5F4',
    color: '#57534E',
    fontWeight: '600',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-coach-focus-line': {
    backgroundColor: 'rgba(254, 243, 199, 0.65)',
    boxShadow: 'inset 3px 0 0 #D97706',
  },
});

function createFocusLinesExtension(focusLines: number[]) {
  const focusSet = new Set(focusLines);
  const lineDeco = Decoration.line({ class: 'cm-coach-focus-line' });

  return EditorView.decorations.compute(['doc'], (state) => {
    const builder = new RangeSetBuilder<Decoration>();
    for (let lineNum = 1; lineNum <= state.doc.lines; lineNum++) {
      if (focusSet.has(lineNum)) {
        const line = state.doc.line(lineNum);
        builder.add(line.from, line.from, lineDeco);
      }
    }
    return builder.finish();
  });
}

function getLanguageExtension(language: SupportedLanguage) {
  switch (language) {
    case 'python':
      return python();
    case 'javascript':
      return javascript();
    case 'java':
      return java();
    case 'c':
    case 'cpp':
      return cpp();
    case 'html':
      return html();
    case 'css':
      return css();
  }
}

export const CodeEditor: React.FC<CodeEditorProps> = ({
  code,
  language,
  focusLines,
  onChange,
  onRunShortcut,
}) => {
  const runShortcutRef = useRef(onRunShortcut);
  useEffect(() => {
    runShortcutRef.current = onRunShortcut;
  }, [onRunShortcut]);

  const tabWidth = language === 'python' || language === 'java' || language === 'c' || language === 'cpp' ? 4 : 2;

  const extensions = useMemo(() => {
    const langExt = getLanguageExtension(language);
    const indentExt = indentUnit.of(' '.repeat(tabWidth));
    const runKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          runShortcutRef.current?.();
          return true;
        },
      },
    ]);
    return [
      langExt,
      indentExt,
      lightEditorTheme,
      runKeymap,
      createFocusLinesExtension(focusLines),
    ];
  }, [language, tabWidth, focusLines]);

  return (
    <div className="flex flex-col border-y border-stone-200 bg-white focus-within:ring-1 focus-within:ring-inset focus-within:ring-stone-400">
      <div className="flex items-center justify-between gap-2 px-4 py-1.5 border-b border-stone-200 bg-[#FAF9F5] text-[11px] text-stone-500">
        <div className="flex items-center gap-2">
          <span className="font-mono font-medium text-stone-700">
            {FILENAME_BY_LANG[language]}
          </span>
          <span className="text-stone-300">&middot;</span>
          <span>Live editor (click to edit, Cmd/Ctrl+Enter to run)</span>
        </div>

        <div className="flex items-center gap-2">
          {focusLines.length > 0 && (
            <span className="font-mono text-amber-800 bg-amber-100/80 px-1.5 py-0.5 rounded">
              focus: line{focusLines.length > 1 ? 's' : ''} {focusLines.join(', ')}
            </span>
          )}
          <span className="hidden sm:inline text-stone-400">AI cannot edit</span>
        </div>
      </div>

      <div className="min-h-[250px] max-h-[340px] overflow-auto bg-white">
        <CodeMirror
          value={code}
          height="270px"
          extensions={extensions}
          onChange={(val) => onChange(val)}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            highlightActiveLine: true,
            foldGutter: false,
            dropCursor: true,
            allowMultipleSelections: true,
            indentOnInput: true,
            bracketMatching: true,
            closeBrackets: true,
            autocompletion: false,
            tabSize: tabWidth,
          }}
          aria-label="Student source code editor"
        />
      </div>
    </div>
  );
};
