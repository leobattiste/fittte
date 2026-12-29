import test from "node:test";
import assert from "node:assert/strict";
import { AutoRenewStatus, Environment, InAppOwnershipType, OfferDiscountType, Status, Type, type JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { appleMembershipRecord } from "../lib/apple-barber-plan";
import { APP_STORE_PRODUCTS, PLANS } from "../lib/plans";

const member = "4ee98d26-7781-4c7c-a51d-6cccbdffc815", original = "2000000001122334";
const tx: JWSTransactionDecodedPayload = {
  transactionId: "2000000002233445", originalTransactionId: original, type: Type.AUTO_RENEWABLE_SUBSCRIPTION,
  inAppOwnershipType: InAppOwnershipType.PURCHASED, currency: "USD", price: 14_990,
  productId: APP_STORE_PRODUCTS.month, appAccountToken: member, environment: Environment.PRODUCTION,
  expiresDate: Date.UTC(2027, 1, 1), signedDate: Date.UTC(2027, 0, 1),
};
const signedRenewal = {
  originalTransactionId: original, autoRenewStatus: AutoRenewStatus.ON, autoRenewProductId: APP_STORE_PRODUCTS.month,
  currency: "USD", renewalPrice: 14_990, signedDate: Date.UTC(2027, 0, 2),
};

test("the current Apple rate and billing period come from the verified subscription", () => {
  const record = appleMembershipRecord({ ...tx, offerDiscountType: OfferDiscountType.FREE_TRIAL, price: 0 },
    signedRenewal, Status.ACTIVE, Environment.PRODUCTION, member, original);
  assert.equal(record.p_every, "month");
  assert.equal(record.p_price_milli, 14_990);
  assert.equal(record.p_currency, "USD");
  assert.equal(record.p_free_trial, true);
  assert.equal(record.p_signed, "2027-01-02T00:00:00.000Z");
  assert.equal(12 * PLANS.month.cents - PLANS.year.cents, 3889);
});

test("grace ends on Apple's date, and a refunded transaction immediately loses access", () => {
  const graceEnd = Date.UTC(2027, 1, 5), refundDate = Date.UTC(2027, 0, 20);
  const grace = appleMembershipRecord(tx, { ...signedRenewal, gracePeriodExpiresDate: graceEnd },
    Status.BILLING_GRACE_PERIOD, Environment.PRODUCTION, member, original);
  assert.equal(grace.p_access_until, "2027-02-05T00:00:00.000Z");
  const refunded = appleMembershipRecord({ ...tx, revocationDate: refundDate }, signedRenewal,
    Status.ACTIVE, Environment.PRODUCTION, member, original);
  assert.equal(refunded.p_state, Status.REVOKED);
  assert.equal(refunded.p_access_until, "2027-01-20T00:00:00.000Z");
  assert.equal(refunded.p_auto_renews, false);
});

test("other accounts, environments, products and shared entitlements cannot activate Haircutte", () => {
  for (const altered of [
    { appAccountToken: "other" }, { environment: Environment.SANDBOX }, { productId: "other" },
    { inAppOwnershipType: InAppOwnershipType.FAMILY_SHARED }, { originalTransactionId: "other" },
  ]) {
    assert.throws(() => appleMembershipRecord({ ...tx, ...altered }, signedRenewal, Status.ACTIVE, Environment.PRODUCTION, member, original));
  }
});
