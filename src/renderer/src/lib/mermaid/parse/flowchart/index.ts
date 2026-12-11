import type { DiagramDirection } from '../../../../../../shared/diagram'
import { ensureNode } from '../../graph-model'
import { autoLayoutNodes, layoutFlowchartSubgraphNodes } from '../../layout'
import type {
  FlowchartClassStyleMap,
  FlowchartNodeStyle,
  ParsedMermaidDiagram,
  VisualEdge,
  VisualNode
} from '../../types'
import { parseFlowchartEdgeExpressions } from './edges'
import { parseFlowchartNodeDescriptor } from './nodes'
import {
  applyFlowchartClassAssignment,
  applyFlowchartClassDefinition,
  applyFlowchartEdgeStyle,
  mergeAssignedFlowchartClassStyles,
  parseFlowchartStyleDirective,
  recordFlowchartNodeClasses
} from './styles'
import {
  applySubgraphBoundaries,
  ensureNodeFromFlowchartDescriptor,
  getActiveFlowchartSubgraph,
  getFlowchartSubgraphPathData,
  getSubgraphBoundaryId,
  parseFlowchartDirectionDirective,
  parseFlowchartSubgraphDeclaration,
  recordFlowchartSubgraphNodeId,
  resolveFlowchartSubgraphEndpoint
} from './subgraphs'
import type {
  FlowchartNodeDescriptor,
  FlowchartSubgraphPathData,
  ParsedFlowchartSubgraph
} from './types'

/**
 * Parse Mermaid `flowchart` / `graph` source (already split into lines) into the
 * React Flow graph model. `existingNodes` lets a re-parse preserve current node
 * positions and identity.
 */
export function parseFlowchart(
  lines: string[],
  existingNodes?: Map<string, VisualNode>
): ParsedMermaidDiagram {
  const headerMatch = lines[0]?.match(/^(?:flowchart|graph)\s+(TB|TD|LR|BT|RL)$/)
  const rawDirection = headerMatch?.[1]
  const direction = ((rawDirection === 'TB' ? 'TD' : rawDirection) ?? 'TD') as DiagramDirection

  const nodes = new Map<string, VisualNode>()
  const edges: VisualEdge[] = []
  const edgeIndexById = new Map<number, string>()
  const classStyles = new Map<string, FlowchartNodeStyle>()
  const nodeClassAssignments = new Map<string, string[]>()
  const pendingNodeStyles: Array<{ id: string; style: FlowchartNodeStyle }> = []
  const subgraphStack: string[] = []
  const subgraphs = new Map<string, ParsedFlowchartSubgraph>()
  let linkIndex = 0

  for (const rawLine of lines.slice(1)) {
    const line = rawLine.trim()

    if (!line) {
      continue
    }

    if (line.startsWith('classDef ')) {
      applyFlowchartClassDefinition(line, classStyles)
      continue
    }

    if (line.startsWith('class ')) {
      applyFlowchartClassAssignment(line, nodeClassAssignments)
      continue
    }

    if (line.startsWith('subgraph ')) {
      openFlowchartSubgraph(line, subgraphStack, subgraphs)
      continue
    }

    if (line === 'end') {
      subgraphStack.pop()
      continue
    }

    if (line.startsWith('direction ')) {
      applyFlowchartSubgraphDirection(line, subgraphStack, subgraphs)
      continue
    }

    if (line.startsWith('click ')) {
      continue
    }

    if (line.startsWith('style ')) {
      const directive = parseFlowchartStyleDirective(line)
      if (directive) {
        pendingNodeStyles.push(directive)
      }
      continue
    }

    if (line.startsWith('linkStyle ')) {
      applyFlowchartEdgeStyle(line, edges, edgeIndexById)
      continue
    }

    const parsedLinkCount = tryParseFlowchartEdge(line, nodes, edges, edgeIndexById, nodeClassAssignments, linkIndex, subgraphs, subgraphStack, existingNodes)
    if (parsedLinkCount > 0) {
      linkIndex += parsedLinkCount
      continue
    }

    tryParseFlowchartNode(line, nodes, nodeClassAssignments, subgraphStack, subgraphs, existingNodes)
  }

  applyFlowchartClassStyles(nodes, nodeClassAssignments, classStyles)

  const allNodes = Array.from(nodes.values())
  applySubgraphBoundaries(allNodes, nodes, subgraphs)
  applyPendingFlowchartStyles(pendingNodeStyles, nodes, allNodes, subgraphs, existingNodes)
  const hasSubgraphBoundaries = allNodes.some((node) => node.type === 'subgraphBoundary')

  return {
    diagramType: 'flowchart',
    direction,
    nodes: hasSubgraphBoundaries
      ? layoutFlowchartSubgraphNodes(allNodes, edges, direction, 'flowchart')
      : autoLayoutNodes(allNodes, edges, direction, 'flowchart'),
    edges
  }
}

/** Open a `subgraph` block, wiring it to its parent/child subgraph relations. */
function openFlowchartSubgraph(
  line: string,
  subgraphStack: string[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): void {
  const parsedSubgraph = parseFlowchartSubgraphDeclaration(line)
  if (!parsedSubgraph) {
    return
  }

  const parentSubgraphId = subgraphStack[subgraphStack.length - 1]
  subgraphStack.push(parsedSubgraph.id)

  const existing = subgraphs.get(parsedSubgraph.id)
  subgraphs.set(parsedSubgraph.id, {
    ...parsedSubgraph,
    nodeIds: existing?.nodeIds ?? [],
    childSubgraphIds: existing?.childSubgraphIds ?? [],
    ...(parentSubgraphId ? { parentSubgraphId } : {})
  })

  if (!parentSubgraphId) {
    return
  }

  const parent = subgraphs.get(parentSubgraphId)
  if (parent) {
    if (!parent.childSubgraphIds.includes(parsedSubgraph.id)) {
      parent.childSubgraphIds.push(parsedSubgraph.id)
    }
  } else {
    subgraphs.set(parentSubgraphId, {
      id: parentSubgraphId,
      nodeIds: [],
      childSubgraphIds: [parsedSubgraph.id]
    })
  }
}

/** Apply a `direction` directive to the currently open subgraph. */
function applyFlowchartSubgraphDirection(
  line: string,
  subgraphStack: string[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): void {
  const subgraphId = subgraphStack[subgraphStack.length - 1]
  const parsedDirection = parseFlowchartDirectionDirective(line)
  if (!subgraphId || !parsedDirection) {
    return
  }

  const currentSubgraph = subgraphs.get(subgraphId)
  if (currentSubgraph) {
    currentSubgraph.direction = parsedDirection
  } else {
    subgraphs.set(subgraphId, {
      id: subgraphId,
      direction: parsedDirection,
      nodeIds: [],
      childSubgraphIds: []
    })
  }
}

/** Merge declared `classDef` styles into each node's resolved style. */
function applyFlowchartClassStyles(
  nodes: Map<string, VisualNode>,
  nodeClassAssignments: Map<string, string[]>,
  classStyles: Map<string, FlowchartNodeStyle>
): void {
  for (const node of nodes.values()) {
    const classNames = nodeClassAssignments.get(node.id)
    if (classNames && classNames.length > 0) {
      node.data.flowchartClassNames = [...classNames]

      const assignedClassStyles = classNames.reduce<FlowchartClassStyleMap>((result, className) => {
        const classStyle = classStyles.get(className)
        if (classStyle && Object.keys(classStyle).length > 0) {
          result[className] = { ...classStyle }
        }
        return result
      }, {})

      if (Object.keys(assignedClassStyles).length > 0) {
        node.data.flowchartClassStyles = assignedClassStyles
      }
    }

    const classStyle = mergeAssignedFlowchartClassStyles(node.id, nodeClassAssignments, classStyles)
    if (classStyle) {
      node.data.style = { ...classStyle, ...(node.data.style ?? {}) }
    }
  }
}

/**
 * Apply deferred `style` directives. A target id that names a subgraph is
 * redirected to that subgraph's boundary node so the style does not spawn a
 * phantom standalone node; other ids fall back to the regular node (created on
 * demand, matching Mermaid).
 */
function applyPendingFlowchartStyles(
  directives: Array<{ id: string; style: FlowchartNodeStyle }>,
  nodes: Map<string, VisualNode>,
  allNodes: VisualNode[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>,
  existingNodes?: Map<string, VisualNode>
): void {
  for (const { id, style } of directives) {
    const targetId = subgraphs.has(id) ? getSubgraphBoundaryId(id) : id
    reuseExistingFlowchartNode(nodes, existingNodes, targetId)
    const existed = nodes.has(targetId)
    const node = ensureNode(nodes, targetId)
    if (!existed) {
      allNodes.push(node)
    }
    node.data.style = { ...(node.data.style ?? {}), ...style }
  }
}

/**
 * Pull a node from the previously parsed set into the working map on demand.
 * Only nodes actually referenced by the new code are carried over, so nodes that
 * disappeared from the source are dropped instead of lingering on the canvas.
 */
function reuseExistingFlowchartNode(
  nodes: Map<string, VisualNode>,
  existingNodes: Map<string, VisualNode> | undefined,
  id: string
): void {
  if (!existingNodes || nodes.has(id)) {
    return
  }

  const existing = existingNodes.get(id)
  if (existing) {
    nodes.set(id, existing)
  }
}

/**
 * Parse an edge (or chain of edges) and append to `edges`. Returns the number of
 * links consumed — every link in a chain counts, matching Mermaid's `linkStyle`
 * numbering — or 0 if the line is not an edge.
 */
function tryParseFlowchartEdge(
  line: string,
  nodes: Map<string, VisualNode>,
  edges: VisualEdge[],
  edgeIndexById: Map<number, string>,
  nodeClassAssignments: Map<string, string[]>,
  linkIndex: number,
  subgraphs: Map<string, ParsedFlowchartSubgraph>,
  subgraphStack: string[],
  existingNodes?: Map<string, VisualNode>
): number {
  const parsedEdges = parseFlowchartEdgeExpressions(line)
  if (!parsedEdges || parsedEdges.length === 0) {
    return 0
  }

  parsedEdges.forEach((parsedEdge, offset) => {
    const activeSubgraph = getActiveFlowchartSubgraph(subgraphStack, subgraphs)
    const subgraphPathData = getFlowchartSubgraphPathData(subgraphStack, subgraphs)
    if (activeSubgraph) {
      recordFlowchartSubgraphNodeId(activeSubgraph, parsedEdge.source.id)
      recordFlowchartSubgraphNodeId(activeSubgraph, parsedEdge.target.id)
    }

    const sourceDescriptor = resolveFlowchartSubgraphEndpoint(parsedEdge.source, subgraphs) ?? parsedEdge.source
    const targetDescriptor = resolveFlowchartSubgraphEndpoint(parsedEdge.target, subgraphs) ?? parsedEdge.target

    const sourceNode = ensureEndpointNode(
      nodes,
      sourceDescriptor,
      parsedEdge.source.id,
      nodeClassAssignments,
      subgraphPathData,
      existingNodes
    )
    const targetNode = ensureEndpointNode(
      nodes,
      targetDescriptor,
      parsedEdge.target.id,
      nodeClassAssignments,
      subgraphPathData,
      existingNodes
    )

    // Skip self-loops created when a subgraph endpoint resolves to the same node.
    if (sourceNode.id === targetNode.id && parsedEdge.source.id !== parsedEdge.target.id) {
      return
    }

    const edgeId = `${sourceNode.id}-${targetNode.id}-${edges.length + 1}`
    edges.push({
      id: edgeId,
      source: sourceNode.id,
      target: targetNode.id,
      label: parsedEdge.label,
      data: { lineStyle: parsedEdge.lineStyle }
    })
    edgeIndexById.set(linkIndex + offset, edgeId)
  })

  return parsedEdges.length
}

/**
 * Ensure the node for an edge endpoint exists. Subgraph-path metadata is only
 * attached to endpoints written literally (not to redirected subgraph anchors).
 */
function ensureEndpointNode(
  nodes: Map<string, VisualNode>,
  descriptor: FlowchartNodeDescriptor,
  originalId: string,
  nodeClassAssignments: Map<string, string[]>,
  subgraphPathData: FlowchartSubgraphPathData | undefined,
  existingNodes?: Map<string, VisualNode>
): VisualNode {
  reuseExistingFlowchartNode(nodes, existingNodes, descriptor.id)
  recordFlowchartNodeClasses(nodeClassAssignments, descriptor.id, descriptor.classNames)
  return ensureNodeFromFlowchartDescriptor(
    nodes,
    descriptor,
    descriptor.id === originalId ? subgraphPathData : undefined
  )
}

/** Parse a standalone node declaration. Returns `true` if consumed. */
function tryParseFlowchartNode(
  line: string,
  nodes: Map<string, VisualNode>,
  nodeClassAssignments: Map<string, string[]>,
  subgraphStack: string[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>,
  existingNodes?: Map<string, VisualNode>
): boolean {
  const descriptor = parseFlowchartNodeDescriptor(line)
  if (!descriptor) {
    return false
  }

  const activeSubgraph = getActiveFlowchartSubgraph(subgraphStack, subgraphs)
  if (activeSubgraph) {
    recordFlowchartSubgraphNodeId(activeSubgraph, descriptor.id)
  }

  reuseExistingFlowchartNode(nodes, existingNodes, descriptor.id)
  recordFlowchartNodeClasses(nodeClassAssignments, descriptor.id, descriptor.classNames)
  ensureNodeFromFlowchartDescriptor(nodes, descriptor, getFlowchartSubgraphPathData(subgraphStack, subgraphs))
  return true
}
