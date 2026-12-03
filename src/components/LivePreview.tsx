import React, { useEffect, useMemo } from 'react';
import type { SupportedLanguage } from '../../shared/types.js';

interface LivePreviewProps {
  language: SupportedLanguage;
  code: string;
  previewHtml?: string;
  runNonce: number;
  onConsoleEvent: (line: string, isError?: boolean) => void;
}

const DEFAULT_CSS_PREVIEW_HTML = `<div class="card">
  <h3>Preview Card</h3>
  <p>Edit the CSS to inspect layout and styling live.</p>
  <div class="actions">
    <button>Secondary</button>
    <button>Primary</button>
  </div>
</div>`;

const BRIDGE_SCRIPT = `<script>
(function () {
  function send(level, args) {
    try {
      var text = Array.prototype.slice.call(args).map(function (a) {
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      parent.postMessage({ __codeCorrectorPreview: true, level: level, text: text }, '*');
    } catch (e) {}
  }
  var origLog = console.log;
  var origWarn = console.warn;
  var origErr = console.error;
  console.log = function () { send('log', arguments); origLog.apply(console, arguments); };
  console.warn = function () { send('warn', arguments); origWarn.apply(console, arguments); };
  console.error = function () { send('error', arguments); origErr.apply(console, arguments); };
  window.addEventListener('error', function (ev) {
    send('error', ['RuntimeError: ' + ev.message + ' (line ' + ev.lineno + ')']);
  });
})();
</script>`;

export const LivePreview: React.FC<LivePreviewProps> = ({
  language,
  code,
  previewHtml,
  runNonce,
  onConsoleEvent,
}) => {
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const payload = event.data as {
        __codeCorrectorPreview?: boolean;
        level?: string;
        text?: string;
      } | null;
      if (!payload?.__codeCorrectorPreview || typeof payload.text !== 'string') {
        return;
      }
      onConsoleEvent(payload.text, payload.level === 'error');
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onConsoleEvent]);

  const srcDoc = useMemo(() => {
    if (language === 'css') {
      return `<!doctype html>
<html>
<head>
<style>${code}</style>
${BRIDGE_SCRIPT}
</head>
<body style="margin:0;padding:16px;background:#faf9f5;">
${previewHtml || DEFAULT_CSS_PREVIEW_HTML}
</body>
</html>`;
    }

    // Inject bridge script right after <head> or at the top so console calls are captured
    if (/<head[^>]*>/i.test(code)) {
      return code.replace(/<head([^>]*)>/i, `<head$1>${BRIDGE_SCRIPT}`);
    }
    return `${BRIDGE_SCRIPT}${code}`;
  }, [language, code, previewHtml, runNonce]);

  return (
    <div className="border-t border-stone-200 bg-white">
      <div className="px-4 py-1.5 border-b border-stone-200 bg-[#FAF9F5] flex items-center justify-between text-[11px] text-stone-500">
        <span>Live Browser Preview</span>
        <span className="font-mono text-stone-400">sandboxed iframe</span>
      </div>
      <iframe
        key={`${language}-${runNonce}`}
        title="Live HTML and CSS preview"
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="w-full h-44 bg-white border-0"
      />
    </div>
  );
};
