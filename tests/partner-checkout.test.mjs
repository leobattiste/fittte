import test from "node:test";
import assert from "node:assert/strict";
const SECRET='test',PARTNER_FEE_CENTS=3900,userFrom=async()=>({id:'applicant'}),billingConfiguration=()=>({configured:true,livemode:false,publishableKey:'test'}), application=async()=>({started_at:'today'}),connectService={applicationPayoutStatus:async()=>({connected:true,complete:true})},json=x=>x,connectResponse=json,fail=(error,status)=>({error,status});
let state,session,creates;
const db=()=>({rpc:async (_,args)=>{if(args.p_expired)state={attempt:'next'};else if(args.p_session)state.session=args.p_session;return {data:state}}});
const stripe=()=>({checkout:{sessions:{retrieve:async()=>session,create:async (data,opts)=>{creates++;assert.equal(opts.idempotencyKey,'partner-fee-'+state.attempt);return session={id:'cs_'+creates,metadata:data.metadata,amount_total:3900,currency:'usd',livemode:false,status:'open',client_secret:'secret'+creates}}}}});
// Exercise the actual route logic with an isolated Stripe client and database.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const source = readFileSync(new URL("../lib/partner-application.ts", import.meta.url), "utf8");
const logic = source.slice(source.indexOf("export async function payFee"),source.indexOf("/** Payout step")).replace("export ","");
const deps = {SECRET, PARTNER_FEE_CENTS, userFrom, billingConfiguration, application, connectService, json, connectResponse, fail, db, stripe};
const payFee = new Function(...Object.keys(deps),stripTypeScriptTypes(logic)+"\nreturn payFee;")(...Object.values(deps));
test('open fee checkout reused, pending and paid checkouts never reopened',async()=>{
state={attempt:'first'};creates=0;
assert.equal((await payFee()).clientSecret,'secret1');
assert.equal((await payFee()).clientSecret,'secret1');
session.status='complete';assert.equal((await payFee()).confirming,true);
state.paid=true;assert.equal((await payFee()).paid,true);assert.equal(creates,1)
});
test('expired checkout rotates only after matching ownership, mode and amount',async()=>{
state={attempt:'first'};creates=0;await payFee();session.status='expired';
session.livemode=true;assert.equal((await payFee()).status,409);
session.livemode=false;session.amount_total=1;assert.equal((await payFee()).status,409);
session.amount_total=3900;session.metadata.user_id='someone_else';assert.equal((await payFee()).status,409);
session.metadata.user_id='applicant';assert.equal((await payFee()).clientSecret,'secret2');assert.equal(creates,2)
});