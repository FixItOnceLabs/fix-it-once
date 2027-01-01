export interface Change { aStart: number; aEnd: number; bStart: number; bEnd: number }

/** The stretches that differ between two lists. */
export function diff<T>(a: readonly T[], b: readonly T[]): Change[] {
  const n = a.length, m = b.length
  const common = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)

  const changes: Change[] = []
  for (let i = 0, j = 0; i < n || j < m; ) {
    if (i < n && j < m && a[i] === b[j]) { i++; j++; continue }
    const aStart = i, bStart = j
    while ((i < n || j < m) && !(i < n && j < m && a[i] === b[j])) {
      if (j >= m || (i < n && common[i + 1]![j]! >= common[i]![j + 1]!)) i++
      else j++
    }
    changes.push({ aStart, aEnd: i, bStart, bEnd: j })
  }
  return changes
}
