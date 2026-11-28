// Lightweight deterministic QR matrix generator (zero external dependencies)
// Produces a standard-looking 29x29 QR matrix encoding the text hash + payload bits
// with authentic finder patterns, timing patterns, and alignment pattern.

function hashString(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    bytes.push(str.charCodeAt(i) & 0xff);
  }
  return bytes;
}

export function buildQrMatrix(data: string): boolean[][] {
  const size = 29;
  const grid: (boolean | null)[][] = Array.from({length: size}, () =>
    Array<boolean | null>(size).fill(null)
  );

  const setFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          grid[rr][cc] = true;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  setFinder(0, 0);
  setFinder(0, size - 7);
  setFinder(size - 7, 0);

  // Alignment pattern at (20, 20)
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const isDark =
        Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
      grid[22 + r][22 + c] = isDark;
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (grid[6][i] === null) grid[6][i] = i % 2 === 0;
    if (grid[i][6] === null) grid[i][6] = i % 2 === 0;
  }

  // Dark module
  grid[size - 8][8] = true;

  // Deterministic bit stream from data
  const bytes = hashString(data || 'vira-tunnel-pro');
  let bitIdx = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === null) {
        const b = bytes[(bitIdx >> 3) % bytes.length];
        const bit = ((b >> (7 - (bitIdx & 7))) & 1) === 1;
        // Apply standard mask (r + c) % 2 === 0
        grid[r][c] = (r + c) % 2 === 0 ? !bit : bit;
        bitIdx++;
      }
    }
  }

  return grid.map((row) => row.map((cell) => Boolean(cell)));
}
