import type { DiagramDirection } from '../../../../../../shared/diagram'
import type { FlowchartEdgeStyle, FlowchartNodeShape } from '../../types'

/** A single node reference parsed from a Mermaid flowchart token (id [+ shape/label/classes]). */
export type FlowchartNodeDescriptor = {
  id: string
  label: string
  shape?: FlowchartNodeShape
  classNames?: string[]
}

/** A single parsed connection between two node descriptors. */
export type FlowchartEdgeDescriptor = {
  source: FlowchartNodeDescriptor
  target: FlowchartNodeDescriptor
  label?: string
  lineStyle: FlowchartEdgeStyle
}

/** State collected for a `subgraph ... end` block while parsing. */
export type ParsedFlowchartSubgraph = {
  id: string
  title?: string
  direction?: DiagramDirection
  nodeIds: string[]
  childSubgraphIds: string[]
  parentSubgraphId?: string
}

/** Ancestor subgraph chain used to annotate a node with its container path. */
export type FlowchartSubgraphPathData = {
  ids: string[]
  titles: Array<string | undefined>
  directions: Array<DiagramDirection | undefined>
}
