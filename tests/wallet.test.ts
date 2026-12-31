import test from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import forge from "node-forge";

process.env.SERVER_SECRET = "test-secret"; process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost:1"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "x";

test("sealed keys open only with the server's secret, and signed notes run out and can't be changed", async () => {
  const { seal, unseal, signNote, readNote } = await import("../lib/sealed");
  assert.equal(unseal(seal("hello")), "hello"); assert.notEqual(seal("hello"), seal("hello"));
  const s = seal("hello"), bad = Buffer.from(s, "base64"); bad[bad.length - 1] ^= 1; assert.throws(() => unseal(bad.toString("base64")));
  const n = signNote("answer", ["u1", "a1"], 10, 1e12); assert.deepEqual(readNote("answer", n, 1e12), ["u1", "a1"]);
  assert.equal(readNote("answer", n, 1e12 + 11 * 6e4), null); assert.equal(readNote("pass", n, 1e12), null); assert.equal(readNote("answer", n.replace("a1", "a2"), 1e12), null); assert.equal(readNote("answer", null), null);
});

/** Stands in for Apple: one certificate that signs, one signed by it for our pass. */
function certificates() {
  const make = (subject: forge.pki.CertificateField[], issuer: forge.pki.CertificateField[], signer: forge.pki.PrivateKey | null, ca: boolean) => {
    const keys = forge.pki.rsa.generateKeyPair(2048), c = forge.pki.createCertificate(); c.publicKey = keys.publicKey; c.serialNumber = ca ? "01" : "02"; c.validity.notBefore = new Date(Date.now() - 864e5); c.validity.notAfter = new Date(Date.now() + 864e5 * 300);
    c.setSubject(subject); c.setIssuer(issuer); c.setExtensions([{ name: "basicConstraints", cA: ca }]); c.sign((signer ?? keys.privateKey) as forge.pki.rsa.PrivateKey, forge.md.sha256.create()); return { pem: forge.pki.certificateToPem(c), key: keys.privateKey };
  };
  const top: forge.pki.CertificateField[] = [{ name: "commonName", value: "Apple Test" }, { name: "organizationalUnitName", value: "G4" }], ca = make(top, top, null, true);
  const own = make([{ type: "0.9.2342.19200300.100.1.1", value: "pass.com.haircutte.test" } as forge.pki.CertificateField, { name: "commonName", value: "Pass Type ID" }, { name: "organizationalUnitName", value: "ABCDE12345" }], top, ca.key, false);
  return { wwdr: ca.pem, cert: own.pem, key: forge.pki.privateKeyToPem(own.key) };
}
test("a pass is signed, says where and when in the client's language, and is void once cancelled", async () => {
  const { buildPass } = await import("../lib/wallet"), c = certificates();
  assert.match(new X509Certificate(c.cert).subject, /UID=pass\.com\.haircutte\.test/);
  const k = { public: c.cert, private: c.key, meta: { passType: "pass.com.haircutte.test", team: "ABCDE12345", expires: new Date(Date.now() + 1e9).toISOString(), wwdr: c.wwdr } };
  const a = { id: "11111111-1111-4111-8111-111111111111", side: "client", startsAt: "2027-01-02T19:30:00Z", endsAt: "2027-01-02T20:15:00Z", timezone: "America/New_York", services: [{ id: "s", name: "Adult haircut", priceCents: 3500, minutes: 45 }], priceCents: 3500, depositCents: 1000, deposit: "paid", status: "confirmed", place: "shop", exact: true, shop: "Kay Coiffure, 4820 W Colonial Dr", directions: "", cancelHours: 24, peer: { id: "b", name: "Jean Baptiste", username: "jb", avatarUrl: null }, updatedAt: "2027-01-01T00:00:00Z", lang: "es", lat: 28.55, lng: -81.4 } as never;
  const open = async (x: never) => { const dir = mkdtempSync(join(tmpdir(), "pass-")), f = join(dir, "a.pkpass"); writeFileSync(f, await buildPass(x, k)); const read = (n: string) => execFileSync("unzip", ["-p", f, n]); return { dir, read, pass: JSON.parse(read("pass.json").toString()), names: Object.keys(JSON.parse(read("manifest.json").toString())) }; };
  const one = await open(a), t = one.pass.eventTicket;
  assert.deepEqual([one.pass.passTypeIdentifier, one.pass.teamIdentifier, one.pass.voided], ["pass.com.haircutte.test", "ABCDE12345", undefined]);
  assert.equal(t.secondaryFields[0].value, "Sábado, 2 de enero a las 2:30\u00a0PM"); assert.equal(t.primaryFields[0].label, "Corte para adultos"); assert.equal(t.auxiliaryFields[1].value, "$25"); assert.ok(one.names.includes("icon@2x.png"));
  // The signature really covers the manifest, with our certificate and the one that made it.
  for (const n of ["signature", "manifest.json"]) writeFileSync(join(one.dir, n), one.read(n)); writeFileSync(join(one.dir, "ca.pem"), c.wwdr);
  execFileSync("openssl", ["smime", "-verify", "-inform", "DER", "-in", join(one.dir, "signature"), "-content", join(one.dir, "manifest.json"), "-CAfile", join(one.dir, "ca.pem"), "-purpose", "any"], { stdio: "pipe" });
  const two = await open({ ...(a as object), status: "cancelled", lang: "en" } as never); assert.equal(two.pass.voided, true); assert.equal(two.pass.eventTicket.secondaryFields[0].value, "Cancelled");
});
