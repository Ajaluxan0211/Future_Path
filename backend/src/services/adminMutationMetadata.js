function asComparable(value) {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object" && typeof value.toNumber === "function") {
    return value.toNumber();
  }
  return value;
}

export function persistedValuesEqual(left, right) {
  const a = asComparable(left);
  const b = asComparable(right);
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === "number" || typeof b === "number") {
    return Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && Number(a) === Number(b);
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => persistedValuesEqual(value, b[index]));
  }
  if (typeof a === "object" || typeof b === "object") {
    if (typeof a !== "object" || typeof b !== "object") return false;
    const leftKeys = Object.keys(a).sort();
    const rightKeys = Object.keys(b).sort();
    return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && persistedValuesEqual(a[key], b[key]));
  }
  return false;
}

export function changedFieldNames(current, validatedData, aliases = {}) {
  return Object.entries(validatedData)
    .filter(([field, value]) => !persistedValuesEqual(current[field], value))
    .map(([field]) => aliases[field] ?? field);
}

export function sameIdSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((id, index) => id === b[index]);
}
