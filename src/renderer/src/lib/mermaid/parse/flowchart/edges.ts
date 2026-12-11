import { normalizeEscapedText } from '../../text-utils'
import type { FlowchartEdgeStyle } from '../../types'
import { parseFlowchartNodeDescriptor, parseFlowchartNodeGroup } from './nodes'
import type { FlowchartEdgeDescriptor } from './types'

/** Matches a single link token followed by optional `|label|` (used for chains). */
const flowchartLinkPattern =
  /\s*(<-->|o--o|x--x|-->|---|-\.->|-\.\-|==>|===|--o|--x)(?:\|([^|]+)\|)?\s*/g

// Each pattern keeps the same capture layout: [source, startToken, label, endToken, target].
const pipeLabelPattern =
  /^(.*?)\s+(<-->|o--o|x--x|-->|---|-\.->|-\.\-|==>|===|--o|--x)\|([^|]+)\|\s+(.*?)$/
const quotedLabelPattern =
  /^(.*?)\s+(--|-\.|==)\s+"((?:\\.|[^"])*)"\s+(-->|---|\.->|\.\-|==>|==)\s+(.*?)$/
const spacedLabelPattern =
  /^(.*?)\s+(--|-\.|==)\s+(.+?)\s+(-->|---|\.->|\.\-|==>|==)\s+(.*?)$/
const simplePattern =
  /^(.*?)\s+(<-->|o--o|x--x|-->|---|-\.->|-\.\-|==>|===|--o|--x)\s+(.*?)$/

/**
 * Parse one line that may contain a single edge, or a chain of edges such as
 * `A --> B --> C`, returning every connection it describes.
 */
export function parseFlowchartEdgeExpressions(line: string): FlowchartEdgeDescriptor[] | undefined {
  const chainedEdges = parseChainedFlowchartEdgeExpressions(line)
  if (chainedEdges && chainedEdges.length > 0) {
    return chainedEdges
  }

  const singleEdge = parseFlowchartEdgeExpression(line)
  return singleEdge ? [singleEdge] : undefined
}

/** Parse a single labelled or unlabelled connection. */
export function parseFlowchartEdgeExpression(line: string): FlowchartEdgeDescriptor | undefined {
  const pipeLabelMatch = line.match(pipeLabelPattern)
  if (pipeLabelMatch) {
    const [, sourceText, linkToken, label, targetText] = pipeLabelMatch
    return createFlowchartEdgeDescriptor(
      sourceText,
      targetText,
      parseFlowchartLineStyle(linkToken),
      normalizeEscapedText(label)
    )
  }

  const quotedLabelMatch = line.match(quotedLabelPattern)
  if (quotedLabelMatch) {
    const [, sourceText, startToken, label, endToken, targetText] = quotedLabelMatch
    const lineStyle = parseFlowchartLineStylePair(startToken, endToken)
    return lineStyle
      ? createFlowchartEdgeDescriptor(sourceText, targetText, lineStyle, normalizeEscapedText(label))
      : undefined
  }

  const spacedLabelMatch = line.match(spacedLabelPattern)
  if (spacedLabelMatch) {
    const [, sourceText, startToken, label, endToken, targetText] = spacedLabelMatch
    const lineStyle = parseFlowchartLineStylePair(startToken, endToken)
    return lineStyle
      ? createFlowchartEdgeDescriptor(sourceText, targetText, lineStyle, normalizeEscapedText(label))
      : undefined
  }

  const simpleMatch = line.match(simplePattern)
  if (!simpleMatch) {
    return undefined
  }

  const [, sourceText, linkToken, targetText] = simpleMatch
  return createFlowchartEdgeDescriptor(sourceText, targetText, parseFlowchartLineStyle(linkToken))
}

/**
 * Parse chained edges (`A --> B --> C`, including `&` groups and `|label|`
 * links). Returns `undefined` when the line is not a link chain.
 */
function parseChainedFlowchartEdgeExpressions(line: string): FlowchartEdgeDescriptor[] | undefined {
  const links = Array.from(line.matchAll(flowchartLinkPattern)).map((match) => ({
    index: match.index ?? -1,
    raw: match[0],
    token: match[1],
    label: match[2]
  }))

  if (links.length === 0) {
    return undefined
  }

  const firstSourceText = line.slice(0, links[0].index).trim()
  let currentSources = parseFlowchartNodeGroup(firstSourceText)
  if (!currentSources || currentSources.length === 0) {
    return undefined
  }

  const parsedEdges: FlowchartEdgeDescriptor[] = []

  for (let index = 0; index < links.length; index += 1) {
    const currentLink = links[index]
    const nextLink = links[index + 1]
    const targetText = line
      .slice(currentLink.index + currentLink.raw.length, nextLink?.index ?? line.length)
      .trim()
    const currentTargets = parseFlowchartNodeGroup(targetText)

    if (!currentTargets || currentTargets.length === 0) {
      return undefined
    }

    for (const source of currentSources) {
      for (const target of currentTargets) {
        parsedEdges.push({
          source,
          target,
          ...(currentLink.label ? { label: normalizeEscapedText(currentLink.label) } : {}),
          lineStyle: parseFlowchartLineStyle(currentLink.token)
        })
      }
    }

    currentSources = currentTargets
  }

  return parsedEdges
}

function createFlowchartEdgeDescriptor(
  sourceText: string,
  targetText: string,
  lineStyle: FlowchartEdgeStyle,
  label?: string
): FlowchartEdgeDescriptor | undefined {
  const source = parseFlowchartNodeDescriptor(sourceText)
  const target = parseFlowchartNodeDescriptor(targetText)

  if (!source || !target) {
    return undefined
  }

  return { source, target, label, lineStyle }
}

/** Map a two-part labelled link (`--` … `-->`, `==` … `==>`, …) to a style. */
function parseFlowchartLineStylePair(
  startToken: string,
  endToken: string
): FlowchartEdgeStyle | undefined {
  switch (`${startToken}|${endToken}`) {
    case '--|-->':
      return 'arrow'
    case '--|---':
      return 'line'
    case '-.|.->':
      return 'dottedArrow'
    case '-.|.-':
      return 'dottedLine'
    case '==|==>':
      return 'thickArrow'
    case '==|==':
      return 'thickLine'
    default:
      return undefined
  }
}

/** Map a single link token to an edge style. */
function parseFlowchartLineStyle(token: string): FlowchartEdgeStyle {
  switch (token) {
    case '<-->':
      return 'bidirectionalArrow'
    case 'o--o':
      return 'bidirectionalCircle'
    case 'x--x':
      return 'bidirectionalCross'
    case '---':
      return 'line'
    case '-.->':
      return 'dottedArrow'
    case '-.-':
      return 'dottedLine'
    case '==>':
      return 'thickArrow'
    case '===':
      return 'thickLine'
    case '--o':
      return 'circleEdge'
    case '--x':
      return 'crossEdge'
    case '-->':
    default:
      return 'arrow'
  }
}
