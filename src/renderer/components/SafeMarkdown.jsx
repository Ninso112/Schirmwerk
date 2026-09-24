import React from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import { leseLinkZiel } from '../../shared/chatLinks.js';
import { springeZu } from '../utils/springe.js';

// Interne Links ("schirmwerk:npcs/2", siehe shared/chatLinks.js) müssen
// die Bereinigung überleben; alles andere bleibt wie im Standardschema.
const SCHEMA = {
  ...defaultSchema,
  protocols: { ...defaultSchema.protocols, href: [...defaultSchema.protocols.href, 'schirmwerk'] },
};

// react-markdown filtert Protokolle zusätzlich selbst.
const urlTransform = (url) => (leseLinkZiel(url) ? url : defaultUrlTransform(url));

// Ein interner Link springt zum Eintrag, statt zu navigieren.
function Link({ href, children, ...rest }) {
  const ziel = leseLinkZiel(href);
  if (!ziel) return <a href={href} {...rest}>{children}</a>;
  return (
    <a
      href={href}
      className="md-eintrag-link"
      onClick={(e) => { e.preventDefault(); springeZu(ziel.type, ziel.id); }}
    >
      {children}
    </a>
  );
}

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
        rehypePlugins={[[rehypeSanitize, SCHEMA]]}
        urlTransform={urlTransform}
        components={{ a: Link }}
      >
        {children || ''}
      </ReactMarkdown>
    </div>
  );
}
