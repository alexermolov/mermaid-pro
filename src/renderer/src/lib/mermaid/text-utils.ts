const labelLineBreakPattern = /<br\s*\/?>/gi

export function escapeLabel(label: string): string {
  return labelTextToMermaid(label).replace(/"/g, '\\"')
}

export function escapeSequenceText(text: string): string {
  return labelTextToMermaid(text)
}

export function escapeQuotedText(text: string): string {
  return labelTextToMermaid(text).replace(/"/g, '\\"')
}

export function escapeClassText(text: string): string {
  return labelTextToMermaid(text)
}

export function escapeStateText(text: string): string {
  return labelTextToMermaid(text)
}

export function escapeErText(text: string): string {
  return escapeQuotedText(text)
}

export function escapeMindmapText(text: string): string {
  return labelTextToMermaid(text)
}

export function normalizeInlineText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** Convert `<br>` / `<br/>` / `<br />` tags into real line breaks. */
export function labelBreaksToNewlines(text: string): string {
  return text.replace(labelLineBreakPattern, '\n')
}

/**
 * Normalize a parsed label while preserving explicit `<br>` line breaks.
 * Whitespace inside each line is collapsed and leading/trailing blank lines are dropped.
 */
export function normalizeLabelText(text: string): string {
  const lines = labelBreaksToNewlines(text)
    .split('\n')
    .map((line) => normalizeInlineText(line))

  while (lines.length > 0 && lines[0] === '') {
    lines.shift()
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }

  return lines.join('\n')
}

/** Serialize a stored label back to Mermaid text, encoding line breaks as `<br/>`. */
export function labelTextToMermaid(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => normalizeInlineText(line))
    .join('<br/>')
}

export function escapeFlowchartPipeLabel(text: string): string {
  return labelTextToMermaid(text).replace(/\|/g, '\\|')
}

export function normalizeEscapedText(text: string): string {
  return normalizeLabelText(text.replace(/\\"/g, '"').replace(/^['"]|['"]$/g, '').trim())
}

export function normalizeFlowchartLabel(text: string): string {
  const normalizedText = normalizeEscapedText(text)
  const labelWithoutLeadingIcon = normalizedText.replace(/^(?:fa[a-z]*):fa-[A-Za-z0-9-]+\s+/i, '')

  return labelWithoutLeadingIcon || normalizedText
}

export function normalizeMindmapLabel(content: string): string {
  return normalizeLabelText(
    content
      .replace(/^root\(\(/, '')
      .replace(/\)\)$/, '')
      .replace(/^['"]|['"]$/g, '')
      .replace(/^[^:]+:\s+/, '')
      .trim()
  )
}
