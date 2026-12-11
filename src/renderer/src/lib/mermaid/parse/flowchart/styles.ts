import type { FlowchartNodeStyle, VisualEdge, VisualNode } from '../../types'
import { parsePixelValue, parseStyleDeclarations } from './tokens'

/**
 * Parse a `style <id> fill:#f00,...` directive into its target id and resolved
 * node style without applying it. Application is deferred until subgraphs have
 * been materialised so that a `style` aimed at a subgraph id resolves to the
 * subgraph boundary instead of creating a phantom standalone node.
 */
export function parseFlowchartStyleDirective(
  line: string
): { id: string; style: FlowchartNodeStyle } | undefined {
  const styleMatch = line.match(/^style\s+(\S+)\s+(.+)$/)
  if (!styleMatch) {
    return undefined
  }

  const [, id, declarationText] = styleMatch
  return { id, style: parseFlowchartNodeStyleDeclarationText(declarationText) }
}

/** Apply a `classDef name fill:...,stroke:...` definition to the style map. */
export function applyFlowchartClassDefinition(
  line: string,
  classStyles: Map<string, FlowchartNodeStyle>
): void {
  const definitionMatch = line.match(/^classDef\s+([^\s]+)\s+(.+?);?$/)
  if (!definitionMatch) {
    return
  }

  const [, classNamesText, declarationText] = definitionMatch
  const style = parseFlowchartNodeStyleDeclarationText(declarationText)

  for (const className of splitList(classNamesText)) {
    classStyles.set(className, {
      ...(classStyles.get(className) ?? {}),
      ...style
    })
  }
}

/** Record a `class id1,id2 className1,className2` assignment. */
export function applyFlowchartClassAssignment(
  line: string,
  nodeClassAssignments: Map<string, string[]>
): void {
  const assignmentMatch = line.match(/^class\s+([^\s]+)\s+([^;]+?);?$/)
  if (!assignmentMatch) {
    return
  }

  const [, nodeIdsText, classNamesText] = assignmentMatch
  const classNames = splitList(classNamesText)

  for (const nodeId of splitList(nodeIdsText)) {
    recordFlowchartNodeClasses(nodeClassAssignments, nodeId, classNames)
  }
}

/** Apply a `linkStyle <index|default> stroke:...,stroke-width:...` directive. */
export function applyFlowchartEdgeStyle(
  line: string,
  edges: VisualEdge[],
  edgeIndexById: Map<number, string>
): void {
  const styleMatch = line.match(/^linkStyle\s+([^\s]+)\s+(.+)$/)
  if (!styleMatch) {
    return
  }

  const [, selectorText, declarationText] = styleMatch
  const targetEdgeIds =
    selectorText.toLowerCase() === 'default'
      ? edges.map((edge) => edge.id)
      : splitList(selectorText)
          .map((item) => edgeIndexById.get(Number(item)))
          .filter((edgeId): edgeId is string => Boolean(edgeId))

  if (targetEdgeIds.length === 0) {
    return
  }

  const declarations = parseStyleDeclarations(declarationText)
  const edgeById = new Map(edges.map((edge) => [edge.id, edge]))

  for (const edgeId of targetEdgeIds) {
    const edge = edgeById.get(edgeId)
    if (!edge) {
      continue
    }

    edge.data = {
      ...(edge.data ?? {}),
      visualStyle: {
        ...(edge.data?.visualStyle ?? {}),
        ...(declarations.stroke ? { strokeColor: declarations.stroke } : {}),
        ...(declarations['stroke-width']
          ? { strokeWidth: parsePixelValue(declarations['stroke-width']) }
          : {})
      }
    }
  }
}

/** Parse `fill`/`stroke`/`color`/`stroke-width` declarations into a node style. */
function parseFlowchartNodeStyleDeclarationText(text: string): FlowchartNodeStyle {
  const declarations = parseStyleDeclarations(text)
  return {
    ...(declarations.fill ? { fillColor: declarations.fill } : {}),
    ...(declarations.stroke ? { strokeColor: declarations.stroke } : {}),
    ...(declarations.color ? { textColor: declarations.color } : {}),
    ...(declarations['stroke-width']
      ? { borderWidth: parsePixelValue(declarations['stroke-width']) }
      : {})
  }
}

/** Append (de-duplicated) class names recorded for a node. */
export function recordFlowchartNodeClasses(
  nodeClassAssignments: Map<string, string[]>,
  nodeId: string,
  classNames: string[] | undefined
): void {
  if (!classNames || classNames.length === 0) {
    return
  }

  const existingClassNames = nodeClassAssignments.get(nodeId) ?? []
  for (const className of classNames) {
    if (!existingClassNames.includes(className)) {
      existingClassNames.push(className)
    }
  }

  nodeClassAssignments.set(nodeId, existingClassNames)
}

/** Merge all `classDef` styles assigned to a node into a single style object. */
export function mergeAssignedFlowchartClassStyles(
  nodeId: string,
  nodeClassAssignments: Map<string, string[]>,
  classStyles: Map<string, FlowchartNodeStyle>
): FlowchartNodeStyle | undefined {
  const classNames = nodeClassAssignments.get(nodeId)
  if (!classNames || classNames.length === 0) {
    return undefined
  }

  const mergedStyle = classNames.reduce<FlowchartNodeStyle>((result, className) => {
    const classStyle = classStyles.get(className)
    return classStyle ? { ...result, ...classStyle } : result
  }, {})

  return Object.keys(mergedStyle).length > 0 ? mergedStyle : undefined
}

function splitList(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}
