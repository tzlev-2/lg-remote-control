export function keyEffect(detected: boolean, known: boolean): 'add' | 'save' | 'forward' {
  if (detected) return 'add';
  return known ? 'save' : 'forward';
}
