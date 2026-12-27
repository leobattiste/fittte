import "server-only";
import { X509Certificate, createPrivateKey, generateKeyPairSync } from "node:crypto";
import { connect } from "node:http2";
import forge from "node-forge";
import { PKPass } from "passkit-generator";
import { camel, offerName, type Appointment } from "./barbers";
import { dollars } from "./format";
import { exactWhen, isLang, lang, setLang, t, type Lang } from "./i18n";
import { keepKey, lasting, readKey, type Kept } from "./sealed";
import { db, SECRET } from "./server";
import { NAME, SITE, SUPPORT_EMAIL } from "./site";
import { WALLET_ART } from "./wallet-art";

/*
 * Apple Wallet passes for confirmed appointments. They need a certificate from Apple's developer site, which an admin sets up once
 * in Admin, Settings: we make the key and the request file, Apple answers with the certificate. Until then the button stays hidden.
 */
let keys: { at: number; k: Promise<Kept | null> } | null = null;
const walletKeys = () => { if (!keys || Date.now() - keys.at > 5 * 60e3) { const k = readKey("wallet"); keys = { at: Date.now(), k }; k.catch(() => { keys = null; }); } return keys.k; };
const usable = (k: Kept | null): k is Kept => Boolean(k?.private && k.public && k.meta.wwdr && Date.parse(k.meta.expires) > Date.now());
export const walletReady = async () => usable(await walletKeys().catch(() => null));
export async function walletStatus() {
  const k = await readKey("wallet"), asked = await readKey("wallet_request"), had = Boolean(k?.public);
  return usable(k) ? { state: "ready" as const, passType: k.meta.passType, team: k.meta.team, expires: k.meta.expires, asked: Boolean(asked?.private) } : { state: asked?.private ? ("asked" as const) : ("none" as const), expired: had };
}
/** Apple's team, once a certificate has told us. */
export const walletTeam = async () => (await walletKeys().catch(() => null))?.meta.team || null;

/** A new key, kept sealed here, and the request file to give Apple. The pass in use keeps working until the new certificate is added. */
export async function requestFile(): Promise<string> {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const key = forge.pki.privateKeyFromPem(privateKey), csr = forge.pki.createCertificationRequest();
  csr.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  csr.setSubject([{ name: "commonName", value: `${NAME} Wallet` }, { name: "emailAddress", value: SUPPORT_EMAIL }, { name: "countryName", value: "US" }]);
  csr.sign(key, forge.md.sha256.create());
  await keepKey("wallet_request", { public: "", private: privateKey, meta: {} }, true);
  return forge.pki.certificationRequestToPem(csr);
}
const field = (c: X509Certificate, name: string) => c.subject.split("\n").find((l) => l.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";
/** Apple's own certificate that signed ours. Each kind has its own address, named by its "OU". */
async function appleCertificate(cert: X509Certificate): Promise<string> {
  const ou = cert.issuer.split("\n").find((l) => l.startsWith("OU="))?.slice(3) ?? "";
  if (!/^G\d$/.test(ou)) throw new Error("This certificate isn't from Apple.");
  const res = await fetch(`https://www.apple.com/certificateauthority/AppleWWDRCA${ou}.cer`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Couldn't get Apple's own certificate. Try again in a minute.");
  const top = new X509Certificate(Buffer.from(await res.arrayBuffer()));
  if (!cert.checkIssued(top) || !cert.verify(top.publicKey)) throw new Error("This certificate isn't from Apple.");
  return top.toString();
}
export async function addCertificate(file: Buffer, issuer = appleCertificate) {
  let cert: X509Certificate; try { cert = new X509Certificate(file); } catch { throw new Error("That file isn't a certificate. Choose pass.cer, the file Apple gave you."); }
  const asked = await readKey("wallet_request"); if (!asked?.private) throw new Error("Download the request file first.");
  if (!cert.checkPrivateKey(createPrivateKey(asked.private))) throw new Error("This certificate was made with another request file. Upload the newest request file to Apple and use what it gives back.");
  const passType = field(cert, "UID"), team = field(cert, "OU"), expires = new Date(cert.validTo).toISOString();
  if (!/^pass\.[\w.-]+$/.test(passType) || !/^[A-Z0-9]{10}$/.test(team)) throw new Error("That's a certificate for something else. In Apple's site choose Pass Type ID.");
  if (Date.parse(expires) < Date.now()) throw new Error("This certificate has expired.");
  await keepKey("wallet", { public: cert.toString(), private: asked.private, meta: { passType, team, expires, wwdr: await issuer(cert) } }, true);
  await keepKey("wallet_request", { public: "", private: "", meta: {} }, true);
  keys = null;
}

export type WalletAppointment = Appointment & { updatedAt: string; lang: string; lat: number | null; lng: number | null };
export async function appointmentFor(id: string): Promise<WalletAppointment | null> {
  const { data, error } = await db().rpc("server_wallet_pass", { p_secret: SECRET, p_id: id });
  if (error) throw new Error("Couldn't load the appointment"); return data ? (camel(data) as WalletAppointment) : null;
}
/** Only an appointment that's settled gets a pass. */
export const canHavePass = (a: Pick<Appointment, "status" | "endsAt">, now = Date.now()) => a.status === "confirmed" && Date.parse(a.endsAt) > now;
export const passPassword = (id: string) => lasting("wallet", id);

export async function buildPass(a: WalletAppointment, given?: Kept): Promise<Buffer> {
  const k = given ?? (await walletKeys()); if (!usable(k)) throw new Error("Wallet isn't set up");
  const l: Lang = isLang(a.lang) ? a.lang : "en", before = lang();
  setLang(l); // everything on the pass is in the client's language; nothing below waits, so no other request sees it
  try { return draw(a, k, l); } finally { setLang(before); }
}
function draw(a: WalletAppointment, k: Kept, l: Lang): Buffer {
  const what = a.services.map((s) => offerName(s.name)).join(", "), over = ["cancelled", "declined", "no_show"].includes(a.status), left = a.priceCents - (a.deposit === "paid" ? a.depositCents : 0);
  const pass = new PKPass(Object.fromEntries(Object.entries(WALLET_ART).map(([n, b]) => [n, Buffer.from(b, "base64")])), { wwdr: k.meta.wwdr, signerCert: k.public, signerKey: k.private }, {
    serialNumber: a.id, description: `${what}, ${a.peer.name}`, organizationName: NAME, passTypeIdentifier: k.meta.passType, teamIdentifier: k.meta.team, sharingProhibited: true, ...(over ? { voided: true } : {}),
    backgroundColor: "rgb(25,25,25)", foregroundColor: "rgb(255,255,255)", labelColor: "rgb(170,170,170)", ...(SITE.startsWith("https://") ? { webServiceURL: `${SITE}/api/wallet`, authenticationToken: passPassword(a.id) } : {}),
  });
  pass.type = "eventTicket";
  pass.primaryFields.push({ key: "who", label: what, value: a.peer.name });
  pass.secondaryFields.push({ key: "when", label: t("When"), value: over ? t("Cancelled") : exactWhen(a.startsAt, a.timezone, l), changeMessage: over ? "%@" : t("Your appointment is now {when}", { when: "%@" }) });
  pass.auxiliaryFields.push({ key: "where", label: t("Where"), value: a.exact ? a.shop : a.place === "mobile" ? t("Your address") : a.shop }, { key: "pay", label: t("In person"), value: dollars(left), textAlignment: "PKTextAlignmentRight" });
  if (a.directions) pass.backFields.push({ key: "directions", label: t("Directions"), value: a.directions });
  pass.backFields.push({ key: "rules", label: t("Cancel"), value: t("Free until {n} hours before", { n: a.cancelHours }) }, { key: "manage", label: t("Move, cancel or message"), value: `${SITE}/appointments?a=${a.id}` });
  pass.setBarcodes({ format: "PKBarcodeFormatQR", message: `${SITE}/appointments?a=${a.id}`, messageEncoding: "iso-8859-1" });
  pass.setRelevantDate(new Date(a.startsAt)); pass.setExpirationDate(new Date(Date.parse(a.endsAt) + 6 * 36e5));
  if (a.place === "shop" && a.lat != null && a.lng != null) pass.setLocations({ latitude: a.lat, longitude: a.lng, relevantText: `${a.peer.name}, ${exactWhen(a.startsAt, a.timezone, l)}` });
  return pass.getAsBuffer();
}

/** Tells the phones that hold this appointment's pass to fetch it again. */
export async function refreshPass(id: string) {
  const { data } = await db().rpc("server_wallet_tokens", { p_secret: SECRET, p_id: id }), tokens = (data ?? []) as string[];
  if (!tokens.length) return;
  const k = await walletKeys(); if (!usable(k)) return;
  const client = connect("https://api.push.apple.com", { cert: k.public, key: k.private }); client.on("error", () => {});
  try {
    await Promise.all(tokens.map((token) => new Promise<void>((done) => {
      const r = client.request({ ":method": "POST", ":path": `/3/device/${token}`, "apns-topic": k.meta.passType }); r.setTimeout(5000, () => { r.close(); done(); });
      r.on("error", () => done()); r.on("end", () => done()); r.resume(); r.end("{}");
    })));
  } finally { client.close(); }
}
