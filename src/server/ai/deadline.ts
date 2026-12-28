import { WorkspaceError } from "../db/client.ts";
const timeout = () => new WorkspaceError("TIMEOUT", "Assistant request timed out.", 504);

/** Stop awaiting work at the HTTP deadline. Existing integrated tools enforce
 * their own inner deadlines and may finish a bounded read/catalog write after
 * cancellation; this does not start more work or undo shared reservations. */
export async function withinDeadline<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  if (signal.aborted) throw timeout();
  let listener: (() => void) | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        listener = () => reject(timeout());
        signal.addEventListener("abort", listener, { once: true });
      }),
      run(),
    ]);
  } finally {
    if (listener) signal.removeEventListener("abort", listener);
  }
}
