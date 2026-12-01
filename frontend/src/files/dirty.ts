const dirty = new Set<string>();

export const setFileDirty = (path: string, value: boolean) => {
  if (value) dirty.add(path);
  else dirty.delete(path);
};

export const isFileDirty = (path: string) => dirty.has(path);
