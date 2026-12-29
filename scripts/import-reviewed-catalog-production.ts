/** Manual operator entrypoint. Never invoke from HTTP, CI, scheduler, Next.js
 * startup or Vercel. Only run AFTER explicit owner and Principal approvals,
 * verified rights, exact disabled sources, and isolated validation. */
import { readFileSync,statSync } from "node:fs";
import { fromNeon } from "../src/server/db/neon.ts";
import { one } from "../src/server/db/client.ts";
import { importReviewedCatalog } from "../src/server/db/catalog-import.ts";
import { CATALOG_PRODUCTION_TARGET,validateProductionCatalogImport } from "../src/server/db/catalog-activation.ts";

function readBounded(path:string,max:number,privateFile=false){
 const s=statSync(path);
 if(!s.isFile()||s.size<1||s.size>max||(privateFile&&(s.mode&0o077)!==0))throw Error("Invalid operator file.");
 return readFileSync(path);
}
async function run(){
 const [payloadPath,...rest]=process.argv.slice(2);
 const urlFile=process.env.EVENTLINK_CATALOG_PRODUCTION_ADMIN_URL_FILE;
 const approvalFile=process.env.EVENTLINK_CATALOG_PRODUCTION_APPROVAL_FILE;
 if(process.env.EVENTLINK_CATALOG_PRODUCTION_IMPORT_ENABLED!=="1"||!payloadPath||rest.length||!urlFile||!approvalFile)throw Error("Production import disabled.");
 const payload=readBounded(payloadPath,524288,true);
 const dsn=readBounded(urlFile,4096,true).toString("utf8").trim();
 const approval:unknown=JSON.parse(readBounded(approvalFile,32768,true).toString("utf8"));
 const validate=()=>validateProductionCatalogImport(payload,approval,dsn,new Date().toISOString());
 const manifest=validate(),db=fromNeon(dsn);
 const actual=await one<{db:string;role:string;login:string;imports:string|null;jobs:string|null;fold:string|null;replica:boolean}>(db,
   "SELECT current_database() AS db,current_user AS role,session_user AS login,to_regclass('public.workspace_catalog_imports')::text AS imports,to_regclass('public.workspace_event_discovery_jobs')::text AS jobs,to_regprocedure('public.workspace_catalog_fold(text)')::text AS fold,pg_is_in_recovery() AS replica");
 if(actual?.db!==CATALOG_PRODUCTION_TARGET.database||actual.role!==CATALOG_PRODUCTION_TARGET.role||
    actual.login!==CATALOG_PRODUCTION_TARGET.role||!actual.imports||!actual.jobs||!actual.fold||actual.replica!==false)
   throw Error("Wrong database or missing prerequisites.");
 // Bind detached reviewed payload to its external approval commit; revalidate
 // time/permissions before each item, preserving existing import atomicity and
 // idempotent ledger. No automatic source registration or cron/provider calls.
 for(let i=0;i<manifest.items.length;i++){
   const fresh=validate();
   const result=await importReviewedCatalog(db,{version:1,reviewRef:fresh.reviewRef,items:[fresh.items[i]]},fresh.reviewRef,new Date().toISOString());
   console.log(JSON.stringify(result));
 }
}
run().catch(()=>{console.error("Production catalog import stopped. Check approved artifact, target, rights and ledger before replay; no automatic retry.");process.exitCode=1;});
