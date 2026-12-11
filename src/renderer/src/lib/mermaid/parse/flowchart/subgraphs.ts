import type { DiagramDirection } from '../../../../../../shared/diagram'
import { ensureNode } from '../../graph-model'
import type { VisualNode } from '../../types'
import { parseFlowchartNodeDescriptor } from './nodes'
import type {
  FlowchartNodeDescriptor,
  FlowchartSubgraphPathData,
  ParsedFlowchartSubgraph
} from './types'

const SUBGRAPH_BOUNDARY_PREFIX = '__sg_'
const SUBGRAPH_BOUNDARY_SUFFIX = '__'

/** Visual id of the boundary container node that wraps a subgraph's children. */
export function getSubgraphBoundaryId(subgraphId: string): string {
  return `${SUBGRAPH_BOUNDARY_PREFIX}${subgraphId}${SUBGRAPH_BOUNDARY_SUFFIX}`
}

/**
 * Parse a `subgraph <id> [title]` declaration. Accepts the compact form
 * (`S1[Title]`), the spaced form (`S1 [Title]`), a quoted title, or a bare id.
 */
export function parseFlowchartSubgraphDeclaration(
  line: string
): { id: string; title?: string } | undefined {
  const payload = line.replace(/^subgraph\s+/, '').trim()
  if (!payload) {
    return undefined
  }

  // Normalise the whitespace between an id and its bracketed/quoted title so
  // `S1 [Title]` is parsed exactly like `S1[Title]`.
  const spacedTitle = payload.match(/^([A-Za-z0-9_:.\-]+)\s+(\[.*\]|\(.*\)|\{.*\}|>.*\])$/)
  const descriptor = parseFlowchartNodeDescriptor(
    spacedTitle ? `${spacedTitle[1]}${spacedTitle[2]}` : payload
  )

  if (descriptor) {
    return {
      id: descriptor.id,
      ...(descriptor.label !== descriptor.id ? { title: descriptor.label } : {})
    }
  }

  // A quoted payload is a title-only subgraph: `subgraph "My Title"`.
  if (/^["']/.test(payload)) {
    const title = payload.replace(/^["']|["']$/g, '').trim()
    return title ? { id: title, title } : undefined
  }

  const fallbackId = payload.split(/\s+/, 1)[0]
  return fallbackId ? { id: fallbackId, title: payload } : undefined
}

/** Parse a `direction LR` directive that appears inside a subgraph. */
export function parseFlowchartDirectionDirective(line: string): DiagramDirection | undefined {
  const match = line.match(/^direction\s+(TB|TD|LR|BT|RL)$/)
  if (!match) {
    return undefined
  }

  return (match[1] === 'TB' ? 'TD' : match[1]) as DiagramDirection
}

/** The innermost open subgraph, or `undefined` when at the top level. */
export function getActiveFlowchartSubgraph(
  subgraphStack: string[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): ParsedFlowchartSubgraph | undefined {
  const subgraphId = subgraphStack[subgraphStack.length - 1]
  return subgraphId ? subgraphs.get(subgraphId) : undefined
}

/**
 * When an edge endpoint names a subgraph, redirect the connection to that
 * subgraph's first (anchor) node, matching Mermaid's behaviour.
 */
export function resolveFlowchartSubgraphEndpoint(
  descriptor: FlowchartNodeDescriptor,
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): FlowchartNodeDescriptor | undefined {
  const subgraph = subgraphs.get(descriptor.id)
  const anchorNodeId = getFlowchartSubgraphAnchorNodeId(subgraph?.id, subgraphs)
  if (!anchorNodeId) {
    return undefined
  }

  return { id: anchorNodeId, label: anchorNodeId }
}

function getFlowchartSubgraphAnchorNodeId(
  subgraphId: string | undefined,
  subgraphs: Map<string, ParsedFlowchartSubgraph>,
  visited = new Set<string>()
): string | undefined {
  if (!subgraphId || visited.has(subgraphId)) {
    return undefined
  }

  visited.add(subgraphId)
  const subgraph = subgraphs.get(subgraphId)
  if (!subgraph) {
    return undefined
  }

  if (subgraph.nodeIds.length > 0) {
    return subgraph.nodeIds[0]
  }

  for (const childSubgraphId of subgraph.childSubgraphIds) {
    const nestedAnchorNodeId = getFlowchartSubgraphAnchorNodeId(childSubgraphId, subgraphs, visited)
    if (nestedAnchorNodeId) {
      return nestedAnchorNodeId
    }
  }

  return undefined
}

/** Register a node id with its containing subgraph (de-duplicated). */
export function recordFlowchartSubgraphNodeId(
  subgraph: ParsedFlowchartSubgraph,
  nodeId: string
): void {
  if (!subgraph.nodeIds.includes(nodeId)) {
    subgraph.nodeIds.push(nodeId)
  }
}

/** Build the ancestor subgraph chain for the currently open subgraphs. */
export function getFlowchartSubgraphPathData(
  subgraphStack: string[],
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): FlowchartSubgraphPathData | undefined {
  if (subgraphStack.length === 0) {
    return undefined
  }

  const ids = [...subgraphStack]
  return {
    ids,
    titles: ids.map((id) => subgraphs.get(id)?.title),
    directions: ids.map((id) => subgraphs.get(id)?.direction)
  }
}

/** Create (or update) a node from an edge-endpoint descriptor, attaching subgraph path data. */
export function ensureNodeFromFlowchartDescriptor(
  nodes: Map<string, VisualNode>,
  descriptor: FlowchartNodeDescriptor,
  subgraphPathData?: FlowchartSubgraphPathData
): VisualNode {
  return ensureNode(nodes, descriptor.id, descriptor.label, {
    ...(descriptor.shape ? { shape: descriptor.shape } : {}),
    ...(subgraphPathData
      ? {
          flowchartSubgraphId: subgraphPathData.ids[subgraphPathData.ids.length - 1],
          flowchartSubgraphTitle: subgraphPathData.titles[subgraphPathData.titles.length - 1],
          flowchartSubgraphDirection:
            subgraphPathData.directions[subgraphPathData.directions.length - 1],
          flowchartSubgraphPathIds: subgraphPathData.ids,
          flowchartSubgraphPathTitles: subgraphPathData.titles,
          flowchartSubgraphPathDirections: subgraphPathData.directions
        }
      : {})
  })
}

/**
 * Materialise every parsed subgraph as a `subgraphBoundary` node and parent its
 * children to it (`parentId` + `extent: 'parent'`), then reorder `allNodes` so
 * parents precede children (a React Flow requirement).
 */
export function applySubgraphBoundaries(
  allNodes: VisualNode[],
  nodeMap: Map<string, VisualNode>,
  subgraphs: Map<string, ParsedFlowchartSubgraph>
): void {
  const created = new Set<string>()

  // Index child subgraphs by parent so the tree can be walked depth-first.
  const childrenByParent = new Map<string, string[]>()
  for (const [subId, entry] of subgraphs) {
    const parent = entry.parentSubgraphId
    if (!parent) {
      continue
    }
    const siblings = childrenByParent.get(parent)
    if (siblings) {
      siblings.push(subId)
    } else {
      childrenByParent.set(parent, [subId])
    }
  }

  const createBoundary = (subId: string): void => {
    if (created.has(subId)) {
      return
    }
    created.add(subId)

    const entry = subgraphs.get(subId)
    if (!entry) {
      return
    }

    const boundaryId = getSubgraphBoundaryId(subId)
    const title = entry.title ?? subId

    const boundaryNode: VisualNode = {
      id: boundaryId,
      type: 'subgraphBoundary',
      position: { x: 0, y: 0 },
      data: { label: title, subgraphTitle: title, subgraphDirection: entry.direction },
      style: { width: 380, height: 260 },
      draggable: true,
      selectable: true
    }
    nodeMap.set(boundaryId, boundaryNode)
    allNodes.push(boundaryNode)

    // Parent child nodes; `extent: 'parent'` keeps them inside the container.
    for (const childNodeId of entry.nodeIds) {
      const child = nodeMap.get(childNodeId)
      if (!child || child.type === 'subgraphBoundary') {
        continue
      }
      child.parentId = boundaryId
      child.extent = 'parent'
      child.data.flowchartSubgraphId = subId
      child.data.flowchartSubgraphTitle = title
    }

    for (const childSubId of childrenByParent.get(subId) ?? []) {
      createBoundary(childSubId)
    }
  }

  // Start from every root subgraph (no parent, or a parent that is not itself a subgraph).
  for (const [subId, entry] of subgraphs) {
    if (!entry.parentSubgraphId || !subgraphs.has(entry.parentSubgraphId)) {
      createBoundary(subId)
    }
  }

  reorderParentsBeforeChildren(allNodes, nodeMap)
}

/**
 * React Flow requires a parent node to appear before its children in the nodes
 * array. Sort by containment depth (stable) so parents come first.
 */
function reorderParentsBeforeChildren(
  allNodes: VisualNode[],
  nodeMap: Map<string, VisualNode>
): void {
  const depth = new Map<string, number>()

  const computeDepth = (nodeId: string): number => {
    const cached = depth.get(nodeId)
    if (cached !== undefined) {
      return cached
    }

    const node = nodeMap.get(nodeId)
    const value = node?.parentId ? computeDepth(node.parentId) + 1 : 0
    depth.set(nodeId, value)
    return value
  }

  for (const node of allNodes) {
    computeDepth(node.id)
  }

  allNodes.sort((a, b) => (depth.get(a.id) ?? 0) - (depth.get(b.id) ?? 0))
}
