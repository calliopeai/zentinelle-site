/**
 * Cloudflare Pages Function: POST /api/contact
 * Receives inbound inquiries from the Zentinelle.ai modal and footer forms.
 * Delivers to CONTACT_WEBHOOK_URL (Slack/CRM) and/or RESEND_API_KEY when set.
 */
export async function onRequestPost(context) {
  const { request, env } = context;
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON payload" }), {
      status: 400,
      headers,
    });
  }

  const name = String(body.name || "").trim().slice(0, 200);
  const email = String(body.email || "").trim().slice(0, 254);
  const message = String(body.message || "").trim().slice(0, 4000);
  const source = String(body.source || "zentinelle.ai").trim().slice(0, 100);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return new Response(JSON.stringify({ ok: false, error: "Valid email is required" }), {
      status: 400,
      headers,
    });
  }
  if (!message) {
    return new Response(JSON.stringify({ ok: false, error: "Message is required" }), {
      status: 400,
      headers,
    });
  }

  const record = {
    name: name || "(not provided)",
    email,
    message,
    source,
    received_at: new Date().toISOString(),
  };

  let delivered = false;

  if (env && env.CONTACT_WEBHOOK_URL) {
    const res = await fetch(env.CONTACT_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: `Zentinelle.ai inquiry from ${record.name} <${record.email}> (${record.source}):\n${record.message}`,
        ...record,
      }),
    });
    if (res.ok) delivered = true;
  }

  if (env && env.RESEND_API_KEY) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.CONTACT_FROM_EMAIL || "Zentinelle <noreply@zentinelle.ai>",
        to: [env.CONTACT_TO_EMAIL || "hello@calliope.ai"],
        reply_to: record.email,
        subject: `[Zentinelle.ai] Inquiry from ${record.name}`,
        text: `Name: ${record.name}\nEmail: ${record.email}\nSource: ${record.source}\n\n${record.message}`,
      }),
    });
    if (res.ok) delivered = true;
  }

  if (!delivered) {
    console.log("zentinelle_contact_inquiry", JSON.stringify(record));
    return new Response(
      JSON.stringify({
        ok: false,
        fallback: "mailto:hello@calliope.ai",
        error: "Contact delivery is not configured in this environment. Please email hello@calliope.ai.",
      }),
      { status: 503, headers }
    );
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}
