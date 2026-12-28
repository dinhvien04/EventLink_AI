import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkspaceDb,Statement,QueryResult } from "../../src/server/db/client.ts";
import {
  upsertArtistSubscription,listArtistSubscriptions,setDeliveryPreferences,
  enqueueDelivery,claimDelivery,finishDelivery,reapExhaustedDeliveries,
} from "../../src/server/watchlist/delivery-repository.ts";

const AT="2026-12-28T10:00:00.000Z";
function fakeDb(returns:Record<string,unknown>[]=[]):{db:WorkspaceDb;statements:Statement[]} {
  const statements:Statement[]=[];
  return {statements,db:{
    dialect:"postgres",
    async query<T>(statement:Statement):Promise<QueryResult<T>>{
      statements.push(statement);
      return {rows:returns as T[],changes:returns.length};
    },
    async batch(statements:Statement[]){return statements.map(()=>({rows:[],changes:0}));},
  }};
}

test("artist subscriptions require a stable verified name, consent and a live session",async()=>{
  const {db,statements}=fakeDb([{
    id:"a",owner_id:"owner",artist_key:"artist:1",artist_name:"Artist One",
    enabled:1,notify_status:1,notify_release:1,created_at:AT,updated_at:AT,
  }]);
  const actual=await upsertArtistSubscription(db,"owner",{artistKey:"Artist:1",artistName:"Artist One"},AT);
  assert.equal(actual.artistKey,"artist:1");
  assert.equal(actual.notifyRelease,true);
  assert.match(statements[0].sql,/ON CONFLICT\(owner_id,artist_key\)/);
  assert.ok(statements[0].sql.includes("s.expires_at>?"));
  await assert.rejects(upsertArtistSubscription(db,"owner",{artistKey:"",artistName:"Artist One"},AT),/Invalid artistKey/);
  await assert.rejects(upsertArtistSubscription(db,"owner",{artistKey:"one",artistName:"name",notifyStatus:false,notifyRelease:false},AT),/alert condition/);
  assert.equal((await listArtistSubscriptions(db,"owner")).length,1);
});
test("external delivery preferences are opt-in and are scoped to the session",async()=>{
  const {db,statements}=fakeDb([{owner_id:"owner"}]);
  await setDeliveryPreferences(db,"owner",{emailEnabled:true,pushEnabled:false},AT);
  assert.match(statements[0].sql,/workspace_notification_delivery_preferences/);
  assert.ok(statements[0].params?.includes(0));
  await assert.rejects(setDeliveryPreferences(db,"owner",{emailEnabled:1 as unknown as boolean,pushEnabled:true},AT),/Boolean/);
});
test("enqueue is deterministic by existing inbox notification and channel",async()=>{
  const {db,statements}=fakeDb([{id:"queue1",status:"pending"}]);
  const result=await enqueueDelivery(db,"owner","notification1","email",AT);
  assert.equal(result?.id,"queue1");
  assert.match(statements[0].sql,/ON CONFLICT\(notification_id,channel\) DO NOTHING/);
  assert.match(statements[0].sql,/p.email_enabled=1/);
  assert.match(statements[0].sql,/n.created_at>=p.updated_at/);
  await assert.rejects(enqueueDelivery(db,"owner","notification1","sms" as "email",AT),/Invalid channel/);
});
test("claims are fenced, SKIP LOCKED, consent-aware and bounded",async()=>{
  const {db,statements}=fakeDb([{
    id:"queue1",notification_id:"notification1",channel:"email",
    lease_token:"token",attempt_count:2,leased_until:AT,
  }]);
  const claim=await claimDelivery(db,AT);
  assert.equal(claim?.attemptNumber,2);
  assert.equal(claim?.leaseToken,"token");
  assert.match(statements[0].sql,/FOR UPDATE OF o SKIP LOCKED/);
  assert.match(statements[0].sql,/s.expires_at>/);
  assert.match(statements[0].sql,/p.email_enabled=1/);
  assert.match(statements[0].sql,/n.created_at>=p.updated_at/);
  assert.match(statements[0].sql,/workspace_notification_attempts/);
  await assert.rejects(claimDelivery(db,AT,0),/Invalid lease duration/);
});
test("acks use lease token and expiry so stale workers cannot update",async()=>{
  const {db,statements}=fakeDb([{id:"queue1"}]);
  const claim={id:"queue1",notificationId:"n",channel:"email" as const,leaseToken:"token",attemptNumber:1,leaseUntil:AT};
  assert.equal(await finishDelivery(db,claim,"retry",AT,"RATE_LIMIT"),true);
  assert.match(statements[0].sql,/o.lease_token=\?/);
  assert.match(statements[0].sql,/o.leased_until>/);
  assert.match(statements[0].sql,/attempt_count=\?/);
  assert.match(statements[0].sql,/workspace_notification_attempts/);
  const count=await reapExhaustedDeliveries(db,AT);
  assert.equal(count,0);
});
test("queue layer rejects SQLite to avoid silent divergent behavior",async()=>{
  const {db}=fakeDb();
  const sqlite={...db,dialect:"sqlite" as const};
  await assert.rejects(claimDelivery(sqlite,AT),/requires PostgreSQL/);
});
