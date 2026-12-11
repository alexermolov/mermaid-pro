import { mermaidTextToGraph } from './src/renderer/src/lib/mermaid.js'

const samples = {
  mindmap: `mindmap
  root((mindmap))
    Research
      On effectiveness<br/>and features
`,
  flowchart: `flowchart TD
  A["First line<br/>second line"] -->|"edge<br/>label"| B["Plain"]
`,
  sequence: `sequenceDiagram
  participant A as Alice<br/>Smith
  A->>B: Hello<br/>world
`
}

for (const [name, code] of Object.entries(samples)) {
  const graph = mermaidTextToGraph(code)
  console.log(`=== ${name} ===`)
  for (const node of graph.nodes) {
    console.log(`node ${node.id}: ${JSON.stringify(node.data.label)}`)
  }
  for (const edge of graph.edges) {
    console.log(`edge ${edge.source}->${edge.target}: ${JSON.stringify(edge.label)}`)
  }
}
