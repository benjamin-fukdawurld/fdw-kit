import { DeepReadonly } from './types.js';

export function deepFreeze<T>(obj: T): DeepReadonly<T> {
  if (obj === null || typeof obj !== 'object' || Object.isFrozen(obj)) {
    return obj as DeepReadonly<T>;
  }

  if (!Object.isFrozen(obj)) {
    Object.freeze(obj);
  }

  Reflect.ownKeys(obj).forEach((key) => {
    const value = (obj as Record<PropertyKey, unknown>)[key];
    if (value !== null && typeof value === 'object') {
      deepFreeze(value);
    }
  });

  return obj as DeepReadonly<T>;
}
