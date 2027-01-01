import { RetrievalError } from "./types.ts";

/** Stop waiting even if a reader or provider ignores cancellation. The same
 * signal also reaches the actual network transport. Never retry on timeout. */
export async function boundedRead<T>(signal:AbortSignal, start:()=>Promise<T>):Promise<T> {
  if (signal.aborted) throw new RetrievalError("TIMEOUT");
  let abort!:()=>void;
  const expired=new Promise<never>((_,reject)=>{
    abort=()=>reject(new RetrievalError("TIMEOUT"));
    signal.addEventListener("abort",abort,{once:true});
  });
  try { return await Promise.race([expired,start()]); }
  finally { signal.removeEventListener("abort",abort); }
}
