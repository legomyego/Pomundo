/**
 * Remembers the last answer. The data of the app is replaced, never changed in place, so the same objects mean
 * the same answer, on whatever screen it is asked for.
 */
export function memoLast<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let last: { args: A; result: R } | null = null;
  return (...args) => {
    if (!last || last.args.length !== args.length || args.some((a, i) => a !== last!.args[i])) {
      last = { args, result: fn(...args) };
    }
    return last.result;
  };
}
