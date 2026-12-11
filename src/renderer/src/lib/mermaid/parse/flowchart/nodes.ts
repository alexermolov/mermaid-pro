import { flowchartShapeAliases } from '../../flowchart-shape-aliases'
import { normalizeEscapedText, normalizeFlowchartLabel } from '../../text-utils'
import type { FlowchartNodeShape } from '../../types'
import { parseMermaidPropertyMap, splitTopLevelFlowchartGroup } from './tokens'
import type { FlowchartNodeDescriptor } from './types'

/**
 * Ordered (most specific first) patterns for the compact Mermaid node syntax,
 * e.g. `A[..]`, `A((..))`, `A{..}`. The expanded `A@{...}` form is handled
 * separately in {@link parseExpandedFlowchartNodeDescriptor}.
 */
const flowchartDescriptorPatterns: Array<[FlowchartNodeShape, RegExp]> = [
  ['doubleCircle', /^([A-Za-z0-9_:.\-]+)\(\(\((.+?)\)\)\)$/],
  ['circle', /^([A-Za-z0-9_:.\-]+)\(\((.+?)\)\)$/],
  ['cylinder', /^([A-Za-z0-9_:.\-]+)\[\((.+?)\)\]$/],
  ['stadium', /^([A-Za-z0-9_:.\-]+)\(\[(.+?)\]\)$/],
  ['subroutine', /^([A-Za-z0-9_:.\-]+)\[\[(.+?)\]\]$/],
  ['hexagon', /^([A-Za-z0-9_:.\-]+)\{\{(.+?)\}\}$/],
  ['diamond', /^([A-Za-z0-9_:.\-]+)\{(.+?)\}$/],
  ['parallelogram', /^([A-Za-z0-9_:.\-]+)\[\/(.+?)\/\]$/],
  ['trapezoid', /^([A-Za-z0-9_:.\-]+)\[\/(.+?)\\\]$/],
  ['inverseTrapezoid', /^([A-Za-z0-9_:.\-]+)\[\\(.+?)\/\]$/],
  ['asymmetric', /^([A-Za-z0-9_:.\-]+)>(.+?)\]$/],
  ['rounded', /^([A-Za-z0-9_:.\-]+)\((.+?)\)$/],
  ['rectangle', /^([A-Za-z0-9_:.\-]+)\[(.+?)\]$/]
]

/**
 * Parse a single node token such as `A`, `A[Label]`, `A((Label)):::cls` or
 * `A@{ shape: cloud, label: "Label" }`. Returns `undefined` when the token is
 * not a recognisable node reference.
 */
export function parseFlowchartNodeDescriptor(
  descriptorText: string
): FlowchartNodeDescriptor | undefined {
  const { descriptor, classNames } = splitFlowchartDescriptorClasses(descriptorText.trim())

  const expandedDescriptor = parseExpandedFlowchartNodeDescriptor(descriptor)
  if (expandedDescriptor) {
    return withClassNames(expandedDescriptor, classNames)
  }

  for (const [shape, pattern] of flowchartDescriptorPatterns) {
    const match = descriptor.match(pattern)
    if (match) {
      const [, id, label] = match
      return withClassNames({ id, label: normalizeFlowchartLabel(label), shape }, classNames)
    }
  }

  const plainIdMatch = descriptor.match(/^([A-Za-z0-9_:.\-]+)$/)
  if (plainIdMatch) {
    return withClassNames({ id: plainIdMatch[1], label: plainIdMatch[1] }, classNames)
  }

  return undefined
}

/**
 * Parse a group of `&`-joined node tokens, e.g. the endpoints of
 * `A & B --> C & D`. Returns `undefined` if any token is invalid.
 */
export function parseFlowchartNodeGroup(text: string): FlowchartNodeDescriptor[] | undefined {
  const descriptors = splitTopLevelFlowchartGroup(text).map((part) =>
    parseFlowchartNodeDescriptor(part.trim())
  )

  if (descriptors.some((descriptor) => !descriptor)) {
    return undefined
  }

  return descriptors as FlowchartNodeDescriptor[]
}

/** Parse the Mermaid "expanded" node syntax: `id@{ shape: ..., label: ... }`. */
export function parseExpandedFlowchartNodeDescriptor(
  descriptorText: string
): FlowchartNodeDescriptor | undefined {
  const match = descriptorText.match(/^([A-Za-z0-9_:.\-]+)@\{\s*(.+)\s*\}$/)
  if (!match) {
    return undefined
  }

  const [, id, propertyText] = match
  const properties = parseMermaidPropertyMap(propertyText)
  const shapeToken = properties.shape ? normalizeEscapedText(properties.shape).toLowerCase() : undefined
  const shape = shapeToken ? flowchartShapeAliases[shapeToken] : undefined
  const label = properties.label ? normalizeFlowchartLabel(properties.label) : id

  return {
    id,
    label,
    ...(shape ? { shape } : {})
  }
}

/** Split a trailing `:::className` chain off a node token. */
function splitFlowchartDescriptorClasses(descriptor: string): {
  descriptor: string
  classNames: string[]
} {
  const match = descriptor.match(/^(.*?)(:::[A-Za-z0-9_:-]+(?:\s*:::[A-Za-z0-9_:-]+)*)\s*$/)
  if (!match) {
    return { descriptor, classNames: [] }
  }

  const [, baseDescriptor, suffix] = match
  const classNames = Array.from(suffix.matchAll(/:::([A-Za-z0-9_:-]+)/g))
    .map((item) => item[1])
    .filter(Boolean)

  return {
    descriptor: baseDescriptor.trim(),
    classNames
  }
}

function withClassNames(
  descriptor: FlowchartNodeDescriptor,
  classNames: string[]
): FlowchartNodeDescriptor {
  return classNames.length > 0 ? { ...descriptor, classNames } : descriptor
}
