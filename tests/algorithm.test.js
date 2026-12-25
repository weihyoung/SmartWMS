import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoute } from '../backend/src/algorithms/routePlanner.js';
import { dijkstra,makeGraph } from '../backend/src/algorithms/dijkstra.js';
import { heldKarp } from '../backend/src/algorithms/heldKarp.js';

const node=(id,x=id,y=0,walkable=true)=>({id,x,y,is_walkable:walkable});
const edge=(from_node_id,to_node_id,distance=1,is_walkable=true)=>({from_node_id,to_node_id,distance,is_walkable});
const stop=(location_id,node_id)=>({location_id,node_id,location_code:'L'+location_id});

test('Dijkstra uses weights, skips blocked nodes and edges, and keeps predecessors',()=>{
  const graph=makeGraph([node(1),node(2),node(3),node(4,0,1,false),node(5)],
    [edge(1,2,3),edge(2,3,4),edge(1,3,12),edge(1,4),edge(4,3),edge(1,5,1,false)]);
  const {distances,previous}=dijkstra(graph,1);
  assert.equal(distances.get(3),7);
  assert.equal(previous.get(3),2);
  assert.equal(distances.has(4),false);
  assert.equal(distances.has(5),false);
});
test('exact route agrees with enumeration for distinct start and end',()=>{
  const matrix=[[0,3,7,5,8],[3,0,6,2,9],[7,6,0,5,3],[5,2,5,0,4],[8,9,3,4,0]];
  function permutations(items){
    if(!items.length)return [[]];
    return items.flatMap(first=>permutations(items.filter(item=>item!==first)).map(rest=>[first,...rest]));
  }
  const distance=order=>[...order,4].reduce((total,point,i)=>total+matrix[i?order[i-1]:0][point],0);
  assert.equal(distance(heldKarp(matrix,3)),Math.min(...permutations([1,2,3]).map(distance)));
});
test('planner deduplicates locations, retains distinct bins sharing an aisle and expands path',()=>{
  const route=planRoute({nodes:[1,2,3,4,5].map(id=>node(id)),edges:[edge(1,2),edge(2,3),edge(3,4),edge(4,5)],
    startNode:1,endNode:5,stops:[stop(3,4),stop(1,2),stop(1,2),stop(2,2)]});
  assert.equal(route.stops.length,3);
  assert.equal(route.optimizedDistance,4);
  assert.equal(route.baselineDistance,8);
  assert.deepEqual(route.path.map(point=>point.id),[1,2,3,4,5]);
  assert.equal(route.segments.reduce((total,item)=>total+item.distance,0),route.optimizedDistance);
});
test('route closes at station and explicitly rejects unreachable stops and stations',()=>{
  const input={nodes:[node(1),node(2),node(3,3,0,false)],edges:[edge(1,2,4),edge(2,3)],
    startNode:1,endNode:1,stops:[stop(1,2)]};
  const route=planRoute(input);
  assert.equal(route.optimizedDistance,8);
  assert.deepEqual(route.path.map(point=>point.id),[1,2,1]);
  assert.throws(()=>planRoute({...input,stops:[stop(2,3)]}),{status:422,message:/L2/});
  assert.throws(()=>planRoute({...input,endNode:99}),{status:422,message:/打包区/});
});
test('over ten stops uses heuristic, with identical comparison endpoints',()=>{
  const nodes=Array.from({length:13},(_,i)=>node(i+1));
  const edges=nodes.slice(1).map(({id})=>edge(id-1,id));
  const stops=[12,2,11,3,10,4,9,5,8,6,7].map(id=>stop(id,id));
  const route=planRoute({nodes,edges,startNode:1,endNode:13,stops});
  assert.equal(route.algorithm,'最近邻 + 2-opt');
  assert.equal(route.optimizedDistance,12);
  assert.ok(route.baselineDistance>route.optimizedDistance);
  assert.equal(new Set(route.stops.map(item=>item.location_id)).size,11);
  assert.equal(route.path.at(-1).id,13);
});
test('empty and zero-distance visits are defined',()=>{
  const base={nodes:[node(1)],edges:[],startNode:1,endNode:1};
  assert.equal(planRoute({...base,stops:[]}).optimizedDistance,0);
  assert.equal(planRoute({...base,stops:[stop(2,1)]}).improvement,0);
});
