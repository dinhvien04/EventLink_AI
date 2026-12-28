/** Deliberately test-only operator entrypoint; production rollout requires a separate approval/runbook. */
import { createHash } from "node:crypto";
import { readFileSync,statSync } from "node:fs";
import { fromNeon } from "../src/server/db/neon.ts";
import { one } from "../src/server/db/client.ts";
import { importReviewedCatalog } from "../src/server/db/catalog-import.ts";
async function run(){
 const [manifestPath,reviewRef,expectedSha,...extra]=process.argv.slice(2);
 const urlFile=process.env.EVENTLINK_CATALOG_TEST_URL_FILE;
 if(!manifestPath||!reviewRef||!expectedSha||!/^([a-f0-9]{64})$/.test(expectedSha)||extra.length||!urlFile||process.env.EVENTLINK_CATALOG_IMPORT_ENABLED!=="1"||statSync(manifestPath).size>524288)throw Error("Invalid import invocation.");
 const url=readFileSync(urlFile,"utf8").trim();
 if(!/^\/eventlink_catalog_test_[a-z0-9_]+$/.test(new URL(url).pathname))throw Error("Non-test database refused.");
 const db=fromNeon(url);
 if((await one<{marker:string}>(db,"SELECT marker FROM workspace_catalog_test_guard"))?.marker!=="eventlink-catalog-test-v1")throw Error("Test marker missing.");
 const bytes=readFileSync(manifestPath);
 if(createHash("sha256").update(bytes).digest("hex")!==expectedSha)throw Error("Manifest digest mismatch.");
 const result=await importReviewedCatalog(db,JSON.parse(bytes.toString("utf8")),reviewRef,new Date().toISOString());
 console.log(JSON.stringify(result));
}
run().catch(()=>{console.error("Catalog import stopped; check review, test database and ledger before replay.");process.exitCode=1;});
