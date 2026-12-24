/** Turns an in-app notification into a short email. Plain words, one link back to the app. */
export interface EmailNotice { kind: string; body: string | null; amount_cents: number | null; thread_id: string | null; name: string | null; actor: string | null }

const SITE = "https://www.fittte.com";
const money = (c: number | null) => (c ? `$${(c / 100).toFixed(2)}` : "");

export function composeNotificationEmail(n: EmailNotice): { subject: string; text: string; link: string } | null {
  const who = n.actor || "Someone";
  if (n.kind === "request") return { subject: `${who} sent you a message request`, text: `${who} wants to message you on fittte.`, link: n.thread_id ? `${SITE}/messages/${n.thread_id}` : `${SITE}/messages` };
  if (n.kind === "message") return { subject: `New message from ${who}`, text: `${who} sent you a message on fittte.`, link: n.thread_id ? `${SITE}/messages/${n.thread_id}` : `${SITE}/messages` };
  if (n.kind === "review") {
    const [stars] = (n.body ?? "").split("|");
    return { subject: `${who} left you a review`, text: `${who} left you a ${stars || "new"}-star review.`, link: `${SITE}/dashboard?tab=reviews` };
  }
  if (n.kind === "report") {
    const [reason, about] = (n.body ?? "").split("|");
    return { subject: `New report: ${reason || "no reason given"}`, text: `Someone reported ${about || "a member"} on fittte (${reason || "no reason given"}). Read it and decide what to do in Admin.`, link: `${SITE}/admin` };
  }
  if (n.kind === "booking") {
    const [status, activity, id] = (n.body ?? "").split("|");
    const what = activity || "a session";
    const link = id ? `${SITE}/bookings?b=${id}` : `${SITE}/bookings`;
    const lines: Record<string, [string, string]> = {
      requested: [`New booking request from ${who}`, `${who} wants to book you for ${what}. Accept or decline it in your Dashboard.`],
      accepted: [`${who} accepted your booking`, `${who} accepted your request for ${what}. Pay in the app to confirm it.`],
      declined: [`${who} declined your booking`, `${who} can't make ${what}. Try another time or another partner.`],
      paid: [`${who} paid for ${what}`, `${who} paid ${money(n.amount_cents)} for ${what}. It's on its way to your Stripe balance.`],
      completed: [`${what} is complete`, `Your session for ${what} is marked complete.`],
      cancelled: [`${what} was cancelled`, `Your booking for ${what} was cancelled.`],
      refunded: [`${what} was refunded`, `${who} refunded ${money(n.amount_cents)} for ${what}.`],
      cancelled_refunded: [`${what} was cancelled and refunded`, `Your booking for ${what} was cancelled and ${money(n.amount_cents) || "your payment"} is on its way back to your card.`],
      refund_sent: [`${what} was refunded`, `The payment for ${what} was refunded to your client.`],
      expired: [`${what} wasn't confirmed in time`, `Your booking for ${what} wasn't confirmed before it started, so it was cancelled.`],
      disputed: [`${who} disputed a payment`, `${who} disputed the payment for ${what} with their bank. Respond in Payouts before the deadline.`],
      dispute_won: [`Dispute settled in your favor`, `The payment dispute for ${what} closed in your favor.`],
      dispute_lost: [`Dispute closed for ${what}`, `The payment dispute for ${what} went to your client, so the payment was refunded.`],
      payment_returned: [`Your payment for ${what} is being returned`, `${what} was no longer open when you paid, so ${money(n.amount_cents) || "your payment"} is on its way back to your card.`],
      partner_unavailable: [`Your session for ${what} can't go ahead`, `Your partner's account on fittte was closed, so ${what} can't go ahead. Cancel it in Bookings and you'll get a full refund.`],
      client_unavailable: [`Your session for ${what} can't go ahead`, `Your client's account on fittte was closed, so ${what} can't go ahead. Refund it from the booking in your Dashboard.`],
      charge_failed: [`Your card wasn't charged for ${what}`, `We couldn't charge your saved card for ${what}. Pay in the app to keep the session.`],
    };
    const l = lines[status];
    if (!l) return null;
    // An amount can be missing; don't leave a gap where it would be.
    return { subject: l[0], text: l[1].replace(/ {2,}/g, " "), link: status === "requested" ? `${SITE}/dashboard` : link };
  }
  return null;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function notificationHtml(name: string | null, text: string, link: string) {
  return `<!doctype html><html><body style="margin:0;background:#fff;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#161616">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:20px;font-weight:600;margin:0 0 24px">fittte</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 8px">Hi${name ? ` ${esc(name)}` : ""},</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${esc(text)}</p>
<a href="${esc(link)}" style="display:inline-block;background:#161616;color:#fff;text-decoration:none;border-radius:999px;padding:12px 22px;font-size:16px">Open fittte</a>
<p style="font-size:13px;line-height:1.5;color:rgba(26,26,26,.6);margin:32px 0 0">You're getting this because of activity on your fittte account. Turn off emails in Settings › Notifications.</p>
</div></body></html>`;
}
