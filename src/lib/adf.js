// Convert Atlassian Document Format (ADF) to plain text that keeps structure:
// headings become "## Heading", list items become "- item", task items become
// "- [ ] item" / "- [x] item". Rule checks read this text line by line.

const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock', 'panel', 'rule',
  'table', 'tableRow', 'mediaSingle', 'mediaGroup', 'expand', 'nestedExpand',
]);

function inlineText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  if (node.type === 'mention') return node.attrs?.text || '@user';
  if (node.type === 'emoji') return node.attrs?.text || node.attrs?.shortName || '';
  if (node.type === 'inlineCard' || node.type === 'blockCard' || node.type === 'embedCard') {
    return node.attrs?.url || '';
  }
  if (node.type === 'status') return `[${node.attrs?.text || ''}]`;
  if (node.type === 'date') {
    const ts = Number(node.attrs?.timestamp);
    return Number.isFinite(ts) ? new Date(ts).toISOString().slice(0, 10) : '';
  }
  return (node.content || []).map(inlineText).join('');
}

function walk(node, depth, out) {
  if (!node) return;
  const indent = '  '.repeat(Math.max(0, depth));
  switch (node.type) {
    case 'doc':
      (node.content || []).forEach((c) => walk(c, depth, out));
      return;
    case 'heading':
      out.push(`${'#'.repeat(node.attrs?.level || 2)} ${inlineText(node).trim()}`);
      return;
    case 'paragraph': {
      const t = inlineText(node).trim();
      if (t) t.split('\n').forEach((l) => out.push(indent + l));
      return;
    }
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      (node.content || []).forEach((c) => walk(c, node.type === 'taskList' ? depth : depth, out));
      return;
    case 'listItem': {
      const [first, ...rest] = node.content || [];
      const head = first && !['bulletList', 'orderedList', 'taskList'].includes(first.type)
        ? inlineText(first).trim() : '';
      out.push(`${indent}- ${head}`);
      const nested = head ? rest : node.content || [];
      nested.forEach((c) => walk(c, depth + 1, out));
      return;
    }
    case 'taskItem': {
      const done = node.attrs?.state === 'DONE';
      out.push(`${indent}- [${done ? 'x' : ' '}] ${inlineText(node).trim()}`);
      return;
    }
    case 'decisionList':
      (node.content || []).forEach((c) => out.push(`${indent}- Decision: ${inlineText(c).trim()}`));
      return;
    case 'codeBlock':
      out.push('```');
      out.push(inlineText(node));
      out.push('```');
      return;
    case 'rule':
      out.push('---');
      return;
    case 'tableRow':
      out.push(`| ${(node.content || []).map((cell) => inlineText(cell).trim()).join(' | ')} |`);
      return;
    case 'mediaSingle':
    case 'mediaGroup':
      out.push('[attachment]');
      return;
    default:
      if (node.content) {
        if (BLOCK_TYPES.has(node.type)) {
          (node.content || []).forEach((c) => walk(c, depth, out));
        } else {
          const t = inlineText(node).trim();
          if (t) out.push(indent + t);
        }
      }
  }
}

/** Accepts ADF (object), a plain string (Jira API v2 / wiki text) or null. */
export function adfToText(doc) {
  if (doc == null) return '';
  if (typeof doc === 'string') return doc;
  const out = [];
  walk(doc, 0, out);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Collect every URL found in link marks and smart cards of an ADF doc. */
export function adfUrls(doc) {
  const urls = new Set();
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    if (n.attrs?.url) urls.add(n.attrs.url);
    (n.marks || []).forEach((m) => m.type === 'link' && m.attrs?.href && urls.add(m.attrs.href));
    (n.content || []).forEach(visit);
  };
  if (typeof doc === 'string') {
    (doc.match(/https?:\/\/[^\s)\]|>]+/g) || []).forEach((u) => urls.add(u));
  } else {
    visit(doc);
  }
  return [...urls];
}

/** Minimal ADF document builder for comments. */
export function textToAdf(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  };
}
