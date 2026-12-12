/** מה עושים במפתח חדש: מסך שזוהה ברשת נוסף לרשימה, מסך מוכר שומר מפתח, ואחר נדחה. */
export function keyEffect(detected: boolean, known: boolean): 'add' | 'save' | 'reject' {
  if (detected) return 'add';
  return known ? 'save' : 'reject';
}
