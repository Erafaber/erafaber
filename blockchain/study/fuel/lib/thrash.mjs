// A neighbour that keeps the memory busy (3-slow.mjs): random reads and writes over 256 MB, until it is stopped by its
// PID. It measures nothing; it stands in for a machine whose cache and memory are slower or shared.
const N = 1 << 25, a = new Float64Array(N);
let x = 88172645463325252n & 0xffffffffn, s = Number(x);
for (;;) { for (let i = 0; i < 1 << 20; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[s & (N - 1)] += 1; } }
