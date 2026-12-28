import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { WorkspaceDb, Statement, QueryResult } from "../../src/server/db/client.ts";
/** Tests only: runs the actual migration using SQLite. No production in-memory fallback. */
export class SqliteWorkspace implements WorkspaceDb {
 readonly sqlite=new DatabaseSync(":memory:",{enableForeignKeyConstraints:true});
 constructor(){
  for (const migration of ["0001_workspace.sql","0002_concerts.sql"]) this.sqlite.exec(readFileSync(resolve(process.cwd(),"migrations",migration),"utf8"));
  this.sqlite.exec(readFileSync(resolve(process.cwd(),"tests/workspace/fixtures/smart-sqlite.sql"),"utf8"));
 }
 private run<T>(s:Statement):QueryResult<T>{
  const result=this.sqlite.prepare(s.sql).all(...(s.params??[])) as T[];
  const changes=Number(this.sqlite.prepare("SELECT changes() AS n").get()?.n??0);
  return {rows:result,changes};
 }
 async query<T=Record<string,unknown>>(s:Statement):Promise<QueryResult<T>>{return this.run<T>(s);}
 async batch(stmts:Statement[]):Promise<QueryResult[]>{
  this.sqlite.exec("BEGIN IMMEDIATE");
  try{const results=stmts.map(s=>this.run<Record<string,unknown>>(s));this.sqlite.exec("COMMIT");return results;}
  catch(e){this.sqlite.exec("ROLLBACK");throw e;}
 }
 close(){this.sqlite.close();}
}
