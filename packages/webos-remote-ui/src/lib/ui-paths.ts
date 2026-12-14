// URL parsers collapse dot-only segments. A space prefix is unambiguous for trimmed TV IDs.
export const encodeTvId = (id: string) => encodeURIComponent(id === '.' || id === '..' ? ` ${id}` : id);
export const decodeTvId = (id: string | undefined) => id === ' .' || id === ' ..' ? id.slice(1) : id;
