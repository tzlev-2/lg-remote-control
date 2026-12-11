const finalLetters = 'ךםןףץ';
const regularLetters = 'כמנפצ';

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function endOfDigits(name: string, start: number): number {
  let end = start;
  while (end < name.length && isDigit(name.charCodeAt(end))) end++;
  return end;
}

function significantDigits(name: string, start: number, end: number): string {
  while (start < end && name.charCodeAt(start) === 48) start++;
  return name.slice(start, end);
}

function letterWeight(letter: string): number {
  const final = finalLetters.indexOf(letter);
  const normalized = final >= 0 ? regularLetters.charAt(final) : letter;
  const code = normalized.codePointAt(0)!;
  // Put Hebrew ahead of Latin while keeping digits ahead of both alphabets.
  if (code >= 0x05d0 && code <= 0x05ea) return 65 + (code - 0x05d0) / 32;
  if (/\p{Script=Latin}/u.test(normalized)) return normalized.toLowerCase().codePointAt(0)!;
  return code;
}

export function compareMediaNames(left: string, right: string): number {
  let l = 0;
  let r = 0;
  while (l < left.length && r < right.length) {
    if (isDigit(left.charCodeAt(l)) && isDigit(right.charCodeAt(r))) {
      const lEnd = endOfDigits(left, l);
      const rEnd = endOfDigits(right, r);
      const a = significantDigits(left, l, lEnd);
      const b = significantDigits(right, r, rEnd);
      if (a.length !== b.length) return a.length - b.length;
      if (a !== b) return a < b ? -1 : 1;
      l = lEnd;
      r = rEnd;
    } else {
      const a = String.fromCodePoint(left.codePointAt(l)!);
      const b = String.fromCodePoint(right.codePointAt(r)!);
      const order = letterWeight(a) - letterWeight(b);
      if (order) return order;
      l += a.length;
      r += b.length;
    }
  }
  return (left.length - l) - (right.length - r);
}
