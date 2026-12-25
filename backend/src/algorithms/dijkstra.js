export function makeGraph(nodes, edges) {
  const graph = new Map(nodes.filter(n => n.is_walkable && n.node_type !== 'OBSTACLE').map(n => [n.id, []]));
  for (const edge of edges) {
    const { from_node_id: a, to_node_id: b } = edge;
    const distance = Number(edge.distance);
    if (!edge.is_walkable || !graph.has(a) || !graph.has(b) || !Number.isFinite(distance) || distance <= 0) continue;
    graph.get(a).push([b, distance]);
    graph.get(b).push([a, distance]);
  }
  return graph;
}
export function dijkstra(graph, start) {
  const distances = new Map(), previous = new Map();
  if (!graph.has(start)) return { distances, previous };
  distances.set(start, 0);
  const pending = new Set(graph.keys());
  while (pending.size) {
    let current, best = Infinity;
    for (const node of pending) {
      const distance = distances.get(node) ?? Infinity;
      if (distance < best) [current, best] = [node, distance];
    }
    if (current === undefined) break;
    pending.delete(current);
    for (const [neighbor, weight] of graph.get(current)) {
      const candidate = best + weight;
      if (candidate < (distances.get(neighbor) ?? Infinity)) {
        distances.set(neighbor, candidate);
        previous.set(neighbor, current);
      }
    }
  }
  return { distances, previous };
}
