// P3 path cost. input: { size, grid } where grid is an array of size*size cells, 0 free, 1 wall.
// Breadth-first search from the top-left cell to the bottom-right one, moving in 4 directions.
// Returns the number of moves of a shortest path, or -1 when there is none.
function main(input) {
  const size = input.size;
  const grid = input.grid;
  const cells = size * size;
  const goal = cells - 1;
  if (len(grid) !== cells || grid[0] !== 0 || grid[goal] !== 0) {
    return -1;
  }
  const dist = fill(cells, -1);
  const queue = fill(cells, 0);
  let head = 0;
  let tail = 1;
  dist[0] = 0;
  while (head < tail) {
    const at = queue[head];
    head += 1;
    if (at === goal) {
      return dist[at];
    }
    const x = at % size;
    const d = dist[at] + 1;
    if (x > 0 && grid[at - 1] === 0 && dist[at - 1] === -1) {
      dist[at - 1] = d;
      queue[tail] = at - 1;
      tail += 1;
    }
    if (x < size - 1 && grid[at + 1] === 0 && dist[at + 1] === -1) {
      dist[at + 1] = d;
      queue[tail] = at + 1;
      tail += 1;
    }
    if (at >= size && grid[at - size] === 0 && dist[at - size] === -1) {
      dist[at - size] = d;
      queue[tail] = at - size;
      tail += 1;
    }
    if (at + size < cells && grid[at + size] === 0 && dist[at + size] === -1) {
      dist[at + size] = d;
      queue[tail] = at + size;
      tail += 1;
    }
  }
  return -1;
}
