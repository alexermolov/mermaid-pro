import {
  Background,
  ConnectionMode,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type OnSelectionChangeParams
} from '@xyflow/react'
import { useEffect, type ReactNode } from 'react'
import { EditableNode } from './EditableNode'
import { EditableEdge } from './EditableEdge'
import { SubgraphBoundary } from './SubgraphBoundary'
import type { VisualNode } from '../lib/mermaid'

const nodeTypes = { editableNode: EditableNode, subgraphBoundary: SubgraphBoundary }
const edgeTypes = { editableEdge: EditableEdge }

type FlowTheme = {
  backgroundColor: string
  miniMapMaskColor: string
  miniMapStrokeColor: string
}

type FlowCanvasProps = {
  nodes: VisualNode[]
  edges: Edge[]
  flowTheme: FlowTheme
  /**
   * How handles may be connected while dragging.
   *
   * `Strict` only allows a source handle to connect to a target handle, so a
   * connection drawn from a node's outgoing (source) handle snaps to the
   * incoming (target) handle of the hovered node instead of any nearest handle.
   * `Loose` is required for sequence diagrams, where the source and target
   * handles overlap on the lifeline bottom, so a strict source/target pairing
   * would make it impossible to connect participants.
   */
  connectionMode: ConnectionMode
  onNodesChange: (changes: NodeChange<VisualNode>[]) => void
  onEdgesChange: (changes: EdgeChange[]) => void
  onConnect: (connection: Connection) => void
  onReconnect: (oldEdge: Edge, newConnection: Connection) => void
  onSelectionChange: (params: OnSelectionChangeParams) => void
  fitViewToken: number
  children?: ReactNode
}

export function FlowCanvas({
  nodes,
  edges,
  flowTheme,
  connectionMode,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onReconnect,
  onSelectionChange,
  fitViewToken,
  children
}: FlowCanvasProps): JSX.Element {
  return (
    <section className="canvas-panel">
      {children}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnect={onReconnect}
        onSelectionChange={onSelectionChange}
        connectionMode={connectionMode}
        deleteKeyCode={['Backspace', 'Delete']}
        edgesReconnectable={false}
        reconnectRadius={20}
        minZoom={0.03}
        maxZoom={15}
        fitView
      >
        <FlowViewportSync fitViewToken={fitViewToken} />
        <Background color={flowTheme.backgroundColor} />
        <MiniMap
          zoomable
          pannable
          maskColor={flowTheme.miniMapMaskColor}
          nodeStrokeColor={flowTheme.miniMapStrokeColor}
        />
        <Controls />
      </ReactFlow>
    </section>
  )
}

function FlowViewportSync({ fitViewToken }: { fitViewToken: number }): null {
  const { fitView } = useReactFlow()

  useEffect(() => {
    if (fitViewToken === 0) {
      return
    }

    const frameId = window.requestAnimationFrame(() => {
      void fitView({ padding: 0.18, duration: 250 })
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [fitView, fitViewToken])

  return null
}
