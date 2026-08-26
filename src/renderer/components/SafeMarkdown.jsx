import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize from 'rehype-sanitize';

/**
 * Sicherer Markdown-Renderer.
 * - Entfernt potentiell gefährliche HTML-Knoten (Scripts, Event-Handler, iframes, …)
 * - Behält Standard-Markdown + GFM (Tabellen, Task-Listen, Autolinks)
 */
export default function SafeMarkdown({ children, className }) {
  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
      >
        {children || ''}
      </ReactMarkdown>
    </div>
  );
}
