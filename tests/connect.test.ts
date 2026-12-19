import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { ConnectError, createConnectService } from "../lib/stripe-connect";

const request = () => new Request("https://fellowsheap.example/api/stripe/payouts", { method: "POST", body: JSON.stringify({ account: "acct_someone_else" }) });
function fixture(options: { fresh?: boolean; prefilled?: boolean; closed?: boolean; bankStatus?: string; managed?: boolean; liveMode?: boolean; dueFields?: string[]; user?: boolean; partner?: boolean; applicant?: boolean; configured?: boolean; liveAccount?: boolean; cardStatus?: string; payoutsEnabled?: boolean; bank?: boolean; lookupError?: boolean; persistError?: boolean; legacy?: boolean; v2Missing?: boolean; noAccount?: boolean; owner?: boolean; syncError?: boolean } = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const call = (name: string, ...args: unknown[]) => calls.push({ name, args });
  const account = {
    id: "acct_owned", object: "account", business_type: options.prefilled ? "individual" : undefined, payouts_enabled: options.payoutsEnabled ?? true,
    charges_enabled: true, country: "US", details_submitted: !options.fresh, requirements: { currently_due: [], past_due: [], pending_verification: [] },
    external_accounts: { data: options.bank === false ? [] : [{ object: "bank_account", currency: "usd", status: options.bankStatus ?? "verified", bank_name: "Example Bank", last4: "6789" }] },
  };
  const accountV2 = { closed: options.closed ?? false, defaults: { profile: options.prefilled ? { product_description: "In-person fitness companionship and workout accountability booked through Fittte", business_url: "https://www.fittte.com/@partner_id" } : undefined, responsibilities: { requirements_collector: options.managed ? "application" : "stripe" } }, id: "acct_owned", livemode: options.liveAccount ?? false, configuration: { merchant: { mcc: options.prefilled ? "7999" : undefined, capabilities: { card_payments: { status: options.cardStatus ?? "active" } } } }, requirements: options.dueFields ? {
    summary: { minimum_deadline: { status: "past_due" } },
    entries: options.dueFields.map(description => ({ description, minimum_deadline: { status: "past_due" },
      impact: { restricts_capabilities: [{ configuration: "customer", capability: "automatic_indirect_tax" }] } })),
  } : {} };
  const client = {
    accounts: { update: async (...args: unknown[]) => { call("update", ...args); return account; }, retrieve: async (...args: unknown[]) => { call("accounts.retrieve", ...args); return account; }, createLoginLink: async (...args: unknown[]) => { call("login", ...args); return { url: "https://connect.stripe.com/login/test" }; } },
    v2: { core: {
      accounts: {
        retrieve: async (...args: unknown[]) => { call("v2.retrieve", ...args); if (options.v2Missing) throw { code: "resource_missing" }; return accountV2; },
        create: async (...args: unknown[]) => { call("v2.create", ...args); return accountV2; },
      },
      accountLinks: { create: async (...args: unknown[]) => { call("v2.link", ...args); return { url: "https://connect.stripe.com/setup/test" }; } },
    } },
    balance: { retrieve: async (...args: unknown[]) => { call("balance", ...args); return { livemode: options.liveAccount ?? false, available: [{ currency: "usd", amount: 7800 }, { currency: "eur", amount: 9900 }], pending: [{ currency: "usd", amount: 3200 }] }; } },
    payouts: { list: async (...args: unknown[]) => { call("payouts", ...args); return { data: [
      { id: "po_usd", amount: 4000, currency: "usd", livemode: false, status: "in_transit", arrival_date: 123, created: 100 },
      { id: "po_live", amount: 9999, currency: "usd", livemode: true, status: "paid", arrival_date: 123, created: 100 },
    ] }; } },
    balanceSettings: { retrieve: async (...args: unknown[]) => { call("settings", ...args); return { payments: { payouts: { schedule: { interval: "weekly" } } } }; } },
    accountSessions: { create: async (...args: unknown[]) => { call("session", ...args); return { client_secret: "acct_session_short_lived" }; } },
  } as unknown as Stripe;
  const database = { rpc: async (name: string, args: Record<string, unknown>) => {
    call(name, args);
    if (name === "is_student") return { data: options.partner ?? true, error: null };
    if (name === "server_partner_application") return { data: options.applicant ? { started_at: "2026-12-19T00:00:00Z" } : null, error: null };
    if (name === "server_payout_account") return { data: options.persistError || options.noAccount ? null : { account: "acct_owned", legacy: options.legacy ?? false }, error: options.lookupError ? { message: "private error" } : null };
    if (name === "server_payout_owner") return { data: options.owner ? { user_id: "partner_id" } : null, error: options.lookupError ? { message: "private error" } : null };
    if (name === "server_update_account_status") return { data: null, error: options.syncError ? { message: "retry this event" } : null };
    if (name === "server_set_payout_account") return { data: null, error: options.persistError ? { message: "private db error" } : null };
    throw new Error(`Unexpected RPC ${name}`);
  } };
  const service = createConnectService({
    configuration: () => ({ configured: options.configured ?? true, livemode: options.liveMode ?? false, publishableKey: "pk_test_example", error: "internal configuration detail" }),
    database: () => database, client: () => client,
    user: async () => options.user === false ? null : { id: "partner_id", email: "partner@example.com" }, secret: () => "test_secret", origin: () => "https://fellowsheap.example",
  });
  return { service, calls };
}

test("authentication rejects before touching account data", async () => {
  const { service, calls } = fixture({ user: false });
  await assert.rejects(service.summary(request()), (error) => error instanceof ConnectError && error.status === 401);
  assert.equal(calls.length, 0);
});

test("payout tools need an approved partner or a started partner application", async () => {
  const { service, calls } = fixture({ partner: false });
  await assert.rejects(service.accountSession(request()), (error) => error instanceof ConnectError && error.status === 403);
  assert.deepEqual(calls.map((c) => c.name), ["is_student", "server_partner_application"]);
});

test("applicants can connect payouts during their application and see whether the step is complete", async () => {
  const { service } = fixture({ partner: false, applicant: true });
  assert.deepEqual(await service.applicationPayoutStatus(request()), { connected: true, platformManaged: false, complete: true, chargesEnabled: true });
  const none = fixture({ partner: false, applicant: true, noAccount: true });
  assert.deepEqual(await none.service.applicationPayoutStatus(request()), { connected: false, platformManaged: true, complete: false, chargesEnabled: false });
});

test("misconfigured billing fails without exposing configuration or requesting Stripe data", async () => {
  const { service, calls } = fixture({ configured: false });
  await assert.rejects(service.summary(request()), (error) => error instanceof ConnectError && error.status === 503 && !error.message.includes("internal"));
  assert.equal(calls.length, 0);
});

test("client account IDs are ignored; summary, balance and payouts use server-owned account", async () => {
  const { service, calls } = fixture();
  const result = await service.summary(request());
  assert.deepEqual(result.balance, { availableCents: 7800, pendingCents: 3200 });
  assert.equal(result.payoutSchedule.interval, "weekly");
  assert.equal(result.payouts.length, 1);
  assert.equal(result.payouts[0].id, "po_usd");
  assert("bank" in result);
  assert.deepEqual(result.bank, { bankName: "Example Bank", last4: "6789" });
  assert.deepEqual(calls.find((c) => c.name === "server_payout_account")?.args[0], { p_secret: "test_secret", p_user: "partner_id", p_livemode: false });
  for (const name of ["balance", "payouts", "settings"]) {
    assert.deepEqual(calls.find((c) => c.name === name)?.args[1], { stripeAccount: "acct_owned" });
  }
  assert.equal(JSON.stringify(calls).includes("acct_someone_else"), false);
});

test("charge capability and bank payout readiness are distinct", async () => {
  const noBank = await fixture({ bank: false }).service.getChargeReadiness("acct_owned");
  assert.equal(noBank.chargesEnabled, true);
  assert.equal(noBank.payoutsEnabled, false);
  assert.equal(noBank.status, "pending");
  const pendingCard = await fixture({ cardStatus: "pending" }).service.getChargeReadiness("acct_owned");
  assert.equal(pendingCard.chargesEnabled, false, "v1 charges_enabled=true must not override v2 capability");
});

test("a scoped account from another environment is rejected", async () => {
  const { service, calls } = fixture({ liveAccount: true });
  await assert.rejects(service.accountSession(request()), (error) => error instanceof ConnectError && error.status === 409);
  assert.equal(calls.some((c) => c.name === "session"), false);
});

test("persistence lookup failure cannot cause connected-account creation", async () => {
  const { service, calls } = fixture({ lookupError: true });
  await assert.rejects(service.onboarding(request()), ConnectError);
  assert.equal(calls.some((c) => c.name === "v2.create"), false);
});

test("new account persists ownership before onboarding and is idempotent per user and environment", async () => {
  const { service, calls } = fixture({ persistError: true });
  await assert.rejects(service.onboarding(request()), ConnectError);
  const create = calls.find((c) => c.name === "v2.create");
  assert.deepEqual(create?.args[1], { idempotencyKey: "fittte-connect-v2-none-sandbox-partner_id" });
  assert.equal(calls.some((c) => c.name === "v2.link"), false, "no hosted onboarding links");
});

test("new sandbox accounts use Fittte-managed collection", async () => {
  const { service, calls } = fixture({ noAccount: true });
  assert.deepEqual(await service.onboarding(request()), { connected: true, enabled: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- inspecting a deep Stripe request body
  const params = calls.find((c) => c.name === "v2.create")?.args[0] as Record<string, any>;
  assert.equal(params.dashboard, "none");
  assert.deepEqual(params.defaults.responsibilities, { fees_collector: "application", losses_collector: "application" });
  assert.deepEqual(Object.keys(params.configuration).sort(), ["customer", "merchant"]);
  assert.deepEqual(params.configuration.customer, {});
  assert.equal(params.configuration.merchant.capabilities.card_payments.requested, true);
  assert.equal(params.contact_email, "partner@example.com");
  assert.equal(params.identity.country, "US");
  assert.equal(params.identity.entity_type, "individual");
  assert.equal(params.configuration.merchant.mcc, "7999");
  assert.equal(params.defaults.profile.business_url, "https://fellowsheap.example/@partner_id");
  assert.match(params.defaults.profile.product_description, /fitness companionship/);
  assert.equal("type" in params, false, "never the v1 type parameter");
  const order = calls.map((c) => c.name);
  assert.ok(order.indexOf("server_set_payout_account") > order.indexOf("v2.create"), "ownership saved after create");
  assert.equal(calls.some((c) => c.name === "v2.link" || c.name === "login"), false);
});

test("embedded payouts keep Stripe user authentication and exclude instant payouts", async () => {
  const { service, calls } = fixture();
  const result = await service.accountSession(request());
  assert.equal(result.publishableKey, "pk_test_example");
  const params = calls.find((c) => c.name === "session")?.args[0] as Stripe.AccountSessionCreateParams;
  assert.equal(params.account, "acct_owned");
  assert.equal(params.components.account_onboarding?.enabled, true);
  assert.equal(params.components.payments?.enabled, true);
  assert.equal(params.components.notification_banner?.enabled, true);
  assert.equal(params.components.account_management?.enabled, true);
  assert.equal(params.components.payouts?.features?.standard_payouts, true);
  assert.equal(params.components.payouts?.features?.disable_stripe_user_authentication, undefined);
  assert.equal(params.components.payouts?.features?.instant_payouts, undefined);
});

test("readiness never falls back to v1: a missing v2 account cannot take charges", async () => {
  const { service, calls } = fixture({ v2Missing: true });
  await assert.rejects(service.getChargeReadiness("acct_owned"));
  assert.equal(calls.some((c) => c.name === "accounts.retrieve"), false);
  assert.equal(calls.some((c) => c.name === "v2.create"), false);
});


test("webhook sync ignores unknown accounts without consulting metadata or Stripe", async () => {
  const { service, calls } = fixture();
  await service.syncKnownPayoutAccount("acct_unknown");
  assert.deepEqual(calls.map((call) => call.name), ["server_payout_owner"]);
});

test("webhook sync updates only immutable account-and-mode mapping with fresh v2 readiness", async () => {
  const { service, calls } = fixture({ owner: true, cardStatus: "pending" });
  await service.syncKnownPayoutAccount("acct_owned");
  assert.deepEqual(calls.find((call) => call.name === "server_update_account_status")?.args[0], {
    p_secret: "test_secret", p_account: "acct_owned", p_livemode: false, p_enabled: false,
  });
});

test("webhook persistence failures propagate to the caller for a Stripe retry", async () => {
  const { service } = fixture({ owner: true, syncError: true });
  await assert.rejects(service.syncKnownPayoutAccount("acct_owned"), ConnectError);
});


test("legacy account is adopted only after environment validation, preserving its ID", async () => {
  const { service, calls } = fixture({ legacy: true });
  await service.summary(request());
  const persisted = calls.find((call) => call.name === "server_set_payout_account");
  assert.deepEqual(persisted?.args[0], {
    p_secret: "test_secret", p_user: "partner_id", p_account: "acct_owned", p_enabled: true, p_livemode: false,
  });
  assert.equal(calls.some((call) => call.name === "v2.create"), false);
});


test("onboarding return summary refreshes cached card readiness even if webhook is delayed", async () => {
  const { service, calls } = fixture();
  await service.summary(request());
  const persisted = calls.find((call) => call.name === "server_set_payout_account");
  assert.deepEqual(persisted?.args[0], {
    p_secret: "test_secret", p_user: "partner_id", p_account: "acct_owned", p_enabled: true, p_livemode: false,
  });
});

test("setup requests only the onboarding component even for existing accounts", async () => {
  const { service, calls } = fixture();
  await service.accountSession(new Request("https://example.com/api/stripe/account-session?view=onboarding"));
  const params = calls.find(c => c.name === "session")?.args[0] as Stripe.AccountSessionCreateParams;
  assert.deepEqual(params.components, { account_onboarding: { enabled: true } });
});

test("legacy customer tax alone does not block onboarding, bank requirements still do", async () => {
  const tax = "configuration.customer.shipping.address.country";
  for (const dueFields of [[tax], [tax, "external_account"]]) {
    const { service } = fixture({ dueFields });
    assert.equal((await service.applicationPayoutStatus(request())).complete, dueFields.length === 1);
  }
});

test("site links request only the matching Stripe component for the owned account", async () => {
  for (const destination of ["notification_banner","account_management","payouts","payments","balances","documents"]) {
    const { service, calls } = fixture({ cardStatus: "restricted" });
    await service.accountSession(new Request("https://example.com/api/stripe/account-session?destination=" + destination));
    const params = calls.find(c => c.name === "session")?.args[0] as Stripe.AccountSessionCreateParams;
    assert.equal(params.account, "acct_owned");
    const expected = destination === "payouts"
      ? { enabled: true, features: { standard_payouts: true, edit_payout_schedule: true } }
      : destination === "payments"
        ? { enabled: true, features: { refund_management: true, dispute_management: true, capture_payments: false } }
        : { enabled: true };
    assert.deepEqual(params.components, { [destination]: expected });
  }
});

test("managed live accounts require recent verification before skipping Stripe authentication", async () => {
  const {service,calls} = fixture({managed:true,liveAccount:true,liveMode:true});
  await assert.rejects(service.accountSession(request()), {status:428});
  const verified = (age: number, sub = "partner_id") => {
    const req = request();
    const claims = { sub, amr: [{ method: "otp", timestamp: Math.floor(Date.now()/1000)-age }] };
    req.headers.set("Authorization", "Bearer test." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".test");
    return req;
  };
  await assert.rejects(service.accountSession(verified(1000)), {status:428});
  await assert.rejects(service.accountSession(verified(0,"other")), {status:428});
  assert.equal(calls.some(c=>c.name==="session"), false);
  await service.accountSession(verified(0));
  const params = calls.find(c=>c.name==="session")?.args[0] as Stripe.AccountSessionCreateParams;
  for (const item of [params.components.account_onboarding, params.components.payouts, params.components.account_management, params.components.notification_banner]) {
    assert.equal(item?.features?.disable_stripe_user_authentication,true);
    assert.equal(item?.features?.external_account_collection,true);
  }
});
test("new live accounts assign fees and losses to Fittte", async () => {
  const {service,calls} = fixture({noAccount:true,liveMode:true,liveAccount:true});
  await service.onboarding(request());
  const data = calls.find(c=>c.name==="v2.create")?.args[0] as {defaults:{responsibilities:unknown}};
  assert.deepEqual(data.defaults.responsibilities,{fees_collector:"application",losses_collector:"application"});
});

test("missing and failed bank accounts keep the fee locked and request onboarding", async () => {
  for (const options of [{ bank: false }, { bankStatus: "errored" }, { bankStatus: "verification_failed" }]) {
    const { service, calls } = fixture(options);
    assert.equal((await service.applicationPayoutStatus(request())).complete, false);
    assert.equal((await service.accountSession(request())).onboarding, true);
    const params = calls.find(c => c.name === "session")?.args[0] as Stripe.AccountSessionCreateParams;
    assert.deepEqual(params.components, { account_onboarding: { enabled: true } });
  }
});

test("bank review without outstanding requirements permits completed applications", async () => {
  const { service } = fixture({ payoutsEnabled: false });
  assert.equal((await service.applicationPayoutStatus(request())).complete, true);
});

test("returning partners persist readiness once and never create a second account", async () => {
  const { service, calls } = fixture();
  await service.onboarding(request());
  assert.equal(calls.filter(c => c.name === "server_set_payout_account").length, 1);
  assert.equal(calls.some(c => c.name === "v2.create"), false);
});

test("closed accounts cannot open sessions or silently re-register", async () => {
  const { service, calls } = fixture({ closed: true, legacy: true });
  await assert.rejects(service.onboarding(request()), { status: 410 });
  await assert.rejects(service.accountSession(request()), { status: 410 });
  assert.equal(calls.some(c => c.name === "v2.create" || c.name === "session"), false);
});

test("individual onboarding hides only matching prefilled fields", async () => {
  const req = new Request("https://example.com/api/stripe/account-session?view=onboarding");
  const result = await fixture({ prefilled: true }).service.accountSession(req);
  assert.deepEqual(result.excludedFields, ["identity.entity_type", "configuration.merchant.mcc", "defaults.profile.product_description", "defaults.profile.business_url"]);
  assert.deepEqual((await fixture().service.accountSession(req)).excludedFields, []);
});

test("Stripe corrections and required identity information remain editable", async () => {
  const { service } = fixture({ prefilled: true, dueFields: ["identity.entity_type", "configuration.merchant.mcc", "defaults.profile.business_url", "identity.individual.id_numbers.us_ssn"] });
  assert.deepEqual((await service.accountSession(request())).excludedFields, ["defaults.profile.product_description"]);
});

test("earnings summary discloses the correct fee arrangement", async () => {
  for (const managed of [true, false]) {
    const { service } = fixture({ managed });
    assert.equal((await service.summary(request())).platformManaged, managed);
  }
});

test("dedicated withdrawal page preserves email verification and payout controls", async () => {
  const { service, calls } = fixture({ managed: true });
  const req = new Request("https://example.com/api/stripe/account-session?destination=payouts");
  await assert.rejects(service.accountSession(req), {status:428});
  const claims = { sub: "partner_id", amr: [{ method: "otp", timestamp: Math.floor(Date.now()/1000) }] };
  req.headers.set("Authorization", "Bearer test." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".test");
  await service.accountSession(req);
  const params = calls.find(c => c.name === "session")?.args[0] as Stripe.AccountSessionCreateParams;
  assert.deepEqual(params.components, { payouts: { enabled: true, features: { standard_payouts: true, edit_payout_schedule: true, external_account_collection: true, disable_stripe_user_authentication: true } } });
});

const fresh = { managed: true, prefilled: true, bank: false, fresh: true };
const tokens = { identity: "ct_testabc123", bank: "btok_testabc123", accepted: true };
function deposit(body?: object, age = 0) {
  const claims = {sub:"partner_id",amr:[{method:"otp",timestamp:Math.floor(Date.now()/1000)-age}]};
  return new Request("https://example.com/api/stripe/direct-deposit", { method: body ? "POST" : "GET", body: body && JSON.stringify(body), headers:{authorization:"Bearer test."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".test"} });
}
test("API setup accepts only tokens for the authenticated partner and rechecks readiness", async () => {
  const {service,calls} = fixture(fresh);
  assert.equal((await service.directDeposit(deposit()) as {custom:boolean}).custom,true);
  assert.deepEqual(await service.directDeposit(deposit(tokens)),{complete:false});
  assert.deepEqual(calls.find(c=>c.name==="update")?.args,["acct_owned",{account_token:tokens.identity,external_account:tokens.bank},{idempotencyKey:"deposit-acct_owned-"+tokens.bank}]);
});
test("setup refuses raw details, account overrides, stale codes and missing consent", async () => {
  const {service,calls}=fixture(fresh);
  for (const input of [{...tokens,account:"acct_other"},{...tokens,bank:"000000000"},{...tokens,accepted:false},{...tokens,ssn:"0000"}]) await assert.rejects(service.directDeposit(deposit(input)),{status:400});
  await assert.rejects(service.directDeposit(deposit(tokens,1000)),{status:428});
  assert.ok(!calls.some(c=>c.name==="update"));
});
test("existing bank, submitted and Stripe-managed accounts cannot be overwritten",async()=>{
  for (const change of [{bank:true},{fresh:false},{managed:false}]) {
    const {service,calls}=fixture({...fresh,...change});
    assert.deepEqual(await service.directDeposit(deposit()),{custom:false});
    await assert.rejects(service.directDeposit(deposit(tokens)),{status:409});
    assert.ok(!calls.some(c=>c.name==="update"));
  }
});

test("a replay of the same bank token uses the same Stripe idempotency key",async()=>{
  const {service,calls}=fixture(fresh);
  await service.directDeposit(deposit(tokens));
  await service.directDeposit(deposit(tokens));
  const updates=calls.filter(c=>c.name==="update");
  assert.equal(updates.length,2);
  assert.deepEqual(updates[0].args[2],updates[1].args[2]);
});

test("direct deposit review checks the session before opening a new account", async () => {
  const {service,calls}=fixture({noAccount:true});
  const review=(age:number)=>new Request("https://example.com/api/stripe/connect?view=deposit",{method:"POST",headers:deposit(undefined,age).headers});
  await assert.rejects(service.onboarding(review(1000)),{status:428});
  assert.equal(calls.some(c=>c.name==="v2.create"),false);
  await service.onboarding(review(0));
  assert.equal(calls.filter(c=>c.name==="v2.create").length,1);
});
