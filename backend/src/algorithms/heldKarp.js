export function heldKarp(matrix, count) {
  if (!count) return [];
  const size = 1 << count;
  const costs = Array.from({ length: size }, () => Float64Array.from({ length: count }, () => Infinity));
  const parent = Array.from({ length: size }, () => new Int16Array(count).fill(-1));
  for (let last = 0; last < count; last++) costs[1 << last][last] = matrix[0][last + 1];
  for (let mask = 1; mask < size; mask++) {
    for (let last = 0; last < count; last++) {
      if (!(mask & (1 << last))) continue;
      const rest = mask ^ (1 << last);
      for (let before = 0; before < count; before++) {
        if (!(rest & (1 << before))) continue;
        const cost = costs[rest][before] + matrix[before + 1][last + 1];
        if (cost < costs[mask][last]) {
          costs[mask][last] = cost;
          parent[mask][last] = before;
        }
      }
    }
  }
  let mask = size - 1, last = 0;
  const finish = index => costs[mask][index] + matrix[index + 1][count + 1];
  for (let index = 1; index < count; index++) {
    if (finish(index) < finish(last)) last = index;
  }
  const route = [];
  while (last >= 0) {
    route.push(last + 1);
    const before = parent[mask][last];
    mask ^= 1 << last;
    last = before;
  }
  return route.reverse();
}
