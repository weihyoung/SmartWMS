// The shortest-path matrix is symmetric because warehouse edges are bidirectional.
export function twoOpt(matrix, order, end) {
  const route = [0, ...order, end];
  for (;;) {
    let best = -1e-8, first, last;
    for (let i = 1; i < route.length - 2; i++) {
      for (let j = i + 1; j < route.length - 1; j++) {
        const a = route[i - 1], b = route[i], c = route[j], d = route[j + 1];
        const change = matrix[a][c] + matrix[b][d] - matrix[a][b] - matrix[c][d];
        if (change < best) [best, first, last] = [change, i, j];
      }
    }
    if (first === undefined) return route.slice(1, -1);
    route.splice(first, last - first + 1, ...route.slice(first, last + 1).reverse());
  }
}
