/** A deeply frozen copy of plain objects and arrays; refuses the others. */
export function frozenCopy<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => frozenCopy(item))) as T;
  }
  const prototype = Object.getPrototypeOf(value);
  // The second test accepts the plain objects of another realm.
  if (prototype !== null && Object.getPrototypeOf(prototype) !== null) {
    throw new TypeError(
      `Only plain objects and arrays are supported, not ${value.constructor?.name}`,
    );
  }
  return Object.freeze(
    Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, frozenCopy(item)]),
    ),
  ) as T;
}
