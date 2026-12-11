/**
 * Rendering helpers for inline markup inside visual-editor labels.
 *
 * Mermaid labels support a small set of inline HTML tags (e.g. `<i>`, `<b>`,
 * `<br/>`). The Mermaid preview renders them, but the visual canvas shows the
 * raw label inside an `<input>`/`<textarea>`, so the tags would otherwise be
 * displayed literally. The functions below convert a raw label into safe HTML
 * that can be injected into a display element, while the raw text is still
 * edited through the input.
 */

/**
 * Inline tags that are safe and commonly used in Mermaid labels. Anything not
 * in this set is escaped and rendered as literal text, so arbitrary HTML (and
 * potential XSS such as `<img onerror=...>`) never reaches the DOM.
 */
const allowedInlineTags = new Set([
  'i',
  'em',
  'b',
  'strong',
  'u',
  's',
  'del',
  'strike',
  'code',
  'mark',
  'small',
  'sub',
  'sup',
  'span',
  'br'
])

const inlineTagPattern = /<\s*(\/?)\s*([a-z][a-z0-9]*)\b[^>]*>/gi

/** Escape text so it is safe to embed in an HTML string. */
export function escapeInlineHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Convert a raw Mermaid label into safe HTML for display.
 *
 * Allowed inline tags are kept (attributes are dropped), everything else is
 * escaped, and line breaks become `<br/>` so multi-line labels render the same
 * way as they do in the Mermaid preview.
 */
export function inlineLabelToHtml(text: string): string {
  if (!text) {
    return ''
  }

  let result = ''
  let lastIndex = 0
  inlineTagPattern.lastIndex = 0

  let match: RegExpExecArray | null
  while ((match = inlineTagPattern.exec(text)) !== null) {
    result += escapeInlineHtml(text.slice(lastIndex, match.index))

    const isClosing = match[1] === '/'
    const tag = match[2].toLowerCase()

    if (allowedInlineTags.has(tag)) {
      result += tag === 'br' ? '<br/>' : `<${isClosing ? '/' : ''}${tag}>`
    } else {
      // Unknown tag: keep the original text but escape it so it renders literally.
      result += escapeInlineHtml(match[0])
    }

    lastIndex = inlineTagPattern.lastIndex
  }

  result += escapeInlineHtml(text.slice(lastIndex))

  return result.replace(/\r?\n/g, '<br/>')
}
