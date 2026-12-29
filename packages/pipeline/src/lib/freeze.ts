function isPlain(value: object): boolean {
  if (Array.isArray(value)) return true;
  const prototype = Object.getPrototypeOf(value);
  // The second test accepts the plain objects of another realm.
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

/**
 * A deeply frozen copy, sharing what is already frozen: the caller's objects
 * are neither frozen nor modified.
 *
 * `known` remembers the results, so as not to walk through them again.
 */
export function frozenCopy<T>(value: T, known = new WeakSet<object>()): T {
  if (value === null || typeof value !== 'object' || known.has(value)) {
    return value;
  }
  if (!isPlain(value)) {
    throw new TypeError(
      `Only plain objects and arrays are supported, not ${value.constructor?.name}`,
    );
  }

  const source = value as Record<PropertyKey, unknown>;
  const copy = (
    Array.isArray(value)
      ? new Array(value.length)
      : Object.create(Object.getPrototypeOf(value))
  ) as Record<PropertyKey, unknown>;
  let shared = Object.isFrozen(value);
  for (const key of Reflect.ownKeys(value)) {
    if (!Object.prototype.propertyIsEnumerable.call(value, key)) continue;
    const child = frozenCopy(source[key], known);
    shared &&= child === source[key];
    // Not an assignment, which would give `__proto__` its special meaning.
    Object.defineProperty(copy, key, {
      value: child,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }

  const result = shared ? value : Object.freeze(copy);
  known.add(result);
  return result as T;
}
