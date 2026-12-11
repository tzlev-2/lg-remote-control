function imageType(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  return '';
}

// יש מסכים ששולחים צילום מסך בלי סוג קובץ, ואז מזהים לפי התוכן.
export function imageContentType(header: string | null, bytes: Uint8Array): string | undefined {
  const type = header || imageType(bytes);
  return /^image\/(jpeg|png|gif|webp|bmp)/i.test(type) ? type : undefined;
}
