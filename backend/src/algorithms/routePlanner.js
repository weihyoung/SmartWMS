import { makeGraph, dijkstra } from './dijkstra.js';
import { heldKarp } from './heldKarp.js';
import { nearestNeighbor } from './nearestNeighbor.js';
import { twoOpt } from './twoOpt.js';
import { check } from '../validation.js';

const rounded = value => Math.round(value * 1000) / 1000;
export function planRoute({ nodes, edges, startNode, endNode, stops }) {
  const unique = [...new Map(stops.map(stop => [stop.location_id, stop])).values()];
  const graph = makeGraph(nodes, edges);
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  const vertices = [startNode, ...unique.map(stop => stop.node_id), endNode];
  const paths = new Map([...new Set(vertices)].map(node => [node, dijkstra(graph, node)]));
  const matrix = vertices.map(a => vertices.map(b => paths.get(a).distances.get(b) ?? Infinity));
  for (const [index, distance] of matrix[0].entries()) {
    const label = unique[index - 1]?.location_code ?? (index === 0 ? '起点' : '打包区');
    check(Number.isFinite(distance), label + '不可达，请检查仓库通道', 422);
  }
  const baseline = unique.map((_, index) => index + 1);
  const end = vertices.length - 1;
  function length(order) {
    return [...order, end].reduce((total, point, index) => total + matrix[index ? order[index - 1] : 0][point], 0);
  }
  const exact = unique.length <= 10;
  let optimized = exact ? heldKarp(matrix, unique.length) : twoOpt(matrix, nearestNeighbor(matrix, baseline), end);
  const originalLength = length(baseline);
  if (length(optimized) > originalLength) {
    optimized = exact ? baseline : twoOpt(matrix, baseline, end);
  }
  const optimizedLength = length(optimized);
  const pointOrder = [0, ...optimized, end];
  const segments = [];
  const path = [];
  for (let index = 1; index < pointOrder.length; index++) {
    const a = pointOrder[index - 1], b = pointOrder[index];
    const nodeIds = [vertices[b]];
    const tree = paths.get(vertices[a]);
    while (nodeIds.at(-1) !== vertices[a]) nodeIds.push(tree.previous.get(nodeIds.at(-1)));
    nodeIds.reverse();
    const points = nodeIds.map(node => {
      const { id, x, y } = nodeById.get(node);
      return { id, x, y };
    });
    const label = point => point === 0 ? '拣货起点' : point === end ? '打包出库区' : unique[point - 1].location_code;
    segments.push({ from: label(a), to: label(b), distance: rounded(matrix[a][b]), nodeIds });
    path.push(...(path.length ? points.slice(1) : points));
  }
  return {
    algorithm: exact ? 'Held–Karp' : '最近邻 + 2-opt',
    baselineDistance: rounded(originalLength), optimizedDistance: rounded(optimizedLength),
    savings: rounded(originalLength - optimizedLength),
    improvement: originalLength ? rounded(100 * (originalLength - optimizedLength) / originalLength) : 0,
    baselineOrder: unique.map(stop => stop.location_code),
    stops: optimized.map((point, index) => ({ ...unique[point - 1], sequence: index + 1 })),
    start: nodeById.get(startNode), end: nodeById.get(endNode), segments, path
  };
}
