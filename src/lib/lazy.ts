/**
 * Returns a proxy that defers loading of a heavyweight implementation until
 * its first method call.
 *
 * Storefront repositories use this so the Supabase implementation — and with
 * it the ~200 KB `@supabase/supabase-js` runtime — is code-split into an
 * async chunk instead of shipping in every page's initial bundle. The
 * interface stays identical: every method is async, so callers never notice.
 *
 * Only async-method interfaces are safe here (a synchronous method such as
 * `subscribe()` cannot be proxied — wrap those by hand instead).
 */
export function lazyAsyncSingleton<T extends object>(
  factory: () => Promise<T>
): T {
  let instance: Promise<T> | null = null;
  const load = (): Promise<T> => {
    if (!instance) instance = factory();
    return instance;
  };

  return new Proxy({} as T, {
    get(_target, property) {
      // Never look like a thenable: `await repo` must not trigger a load.
      if (property === "then") return undefined;
      if (typeof property !== "string") return undefined;
      return (...args: unknown[]) =>
        load().then((impl) => {
          const value = (impl as Record<string, unknown>)[property];
          if (typeof value !== "function") return value;
          return (value as (...inner: unknown[]) => unknown).apply(impl, args);
        });
    },
  });
}
