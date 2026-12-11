/**
 * Low-level tokenizing helpers shared by the flowchart parser: splitting on a
 * delimiter while respecting nested quotes/brackets, and parsing Mermaid
 * `style`/`@{}` declaration maps.
 */

type SplitOptions = {
  delimiter: string
  /** When true, `()`, `[]` and `{}` nesting suppresses delimiter splits. */
  trackBrackets: boolean
}

/**
 * Split `text` on `delimiter` at the top level only — ignoring delimiters that
 * appear inside single/double quotes and (optionally) inside balanced brackets.
 */
function splitTopLevel(text: string, { delimiter, trackBrackets }: SplitOptions): string[] {
  const parts: string[] = []
  let current = ''
  let quote: '"' | "'" | undefined
  let round = 0
  let square = 0
  let curly = 0

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]

    if (quote) {
      current += character
      if (character === quote && text[index - 1] !== '\\') {
        quote = undefined
      }
      continue
    }

    if (character === '"' || character === "'") {
      quote = character
      current += character
      continue
    }

    if (trackBrackets) {
      if (character === '(') round += 1
      else if (character === ')') round = Math.max(0, round - 1)
      else if (character === '[') square += 1
      else if (character === ']') square = Math.max(0, square - 1)
      else if (character === '{') curly += 1
      else if (character === '}') curly = Math.max(0, curly - 1)
    }

    if (character === delimiter && round === 0 && square === 0 && curly === 0) {
      if (current.trim()) {
        parts.push(current.trim())
      }
      current = ''
      continue
    }

    current += character
  }

  if (current.trim()) {
    parts.push(current.trim())
  }

  return parts
}

/**
 * Split a source group such as `A & B & C` into individual node tokens.
 * Brackets are respected so `A[label & more]` is not split.
 */
export function splitTopLevelFlowchartGroup(text: string): string[] {
  return splitTopLevel(text, { delimiter: '&', trackBrackets: true })
}

/** Split the body of a Mermaid `@{}` block into `key: value` entries. */
export function parseMermaidPropertyMap(text: string): Record<string, string> {
  const properties: Record<string, string> = {}

  for (const entry of splitTopLevel(text, { delimiter: ',', trackBrackets: false })) {
    const separatorIndex = entry.indexOf(':')
    if (separatorIndex === -1) {
      continue
    }

    const key = entry.slice(0, separatorIndex).trim()
    const value = entry.slice(separatorIndex + 1).trim()
    if (key && value) {
      properties[key] = value
    }
  }

  return properties
}

/** Parse comma-separated `key:value` declarations from `style`/`classDef`/`linkStyle`. */
export function parseStyleDeclarations(text: string): Record<string, string> {
  const declarations: Record<string, string> = {}

  for (const declaration of text.split(',')) {
    const [key, value] = declaration.split(':').map((item) => item.trim())
    if (key && value) {
      declarations[key] = value
    }
  }

  return declarations
}

/** Parse a CSS pixel value like `4px` into a number, or `undefined` if non-numeric. */
export function parsePixelValue(value: string): number | undefined {
  const numericValue = Number.parseFloat(value.replace(/px$/i, ''))
  return Number.isFinite(numericValue) ? numericValue : undefined
}
