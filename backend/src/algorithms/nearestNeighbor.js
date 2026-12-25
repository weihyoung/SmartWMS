export function nearestNeighbor(matrix, points) {
  const remaining = new Set(points);
  const order = [];
  let current = 0;
  while (remaining.size) {
    let closest;
    for (const point of remaining) {
      if (closest === undefined || matrix[current][point] < matrix[current][closest]) closest = point;
    }
    remaining.delete(closest);
    order.push(closest);
    current = closest;
  }
  return order;
}
