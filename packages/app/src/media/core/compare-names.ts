/** Compare digit runs numerically without ICU's numeric collation option. */
export function compareNames(a: string, b: string): number {
  const left = a.split(/([0-9]+)/);
  const right = b.split(/([0-9]+)/);
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const leftPart = left[i];
    const rightPart = right[i];
    if (leftPart === rightPart) continue;
    if (i % 2 === 1) {
      const x = leftPart.replace(/^0+/, '');
      const y = rightPart.replace(/^0+/, '');
      const order = x.length - y.length || x.localeCompare(y);
      if (order) return order;
    } else {
      const order = String(leftPart).localeCompare(String(rightPart));
      if (order) return order;
    }
  }
  return left.length - right.length;
}
