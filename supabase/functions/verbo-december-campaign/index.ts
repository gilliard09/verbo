import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const resendKey = Deno.env.get("RESEND_API_KEY")!;
const ANUAL = "https://pay.cakto.com.br/3yyzu7n_1397670";
const VITALICIO = "https://pay.cakto.com.br/c8f54qd_1397664";
const BASE_URL = "https://auuancsrpqaununsuigy.supabase.co/functions/v1/verbo-december-campaign";

const client = () => createClient(supabaseUrl, serviceKey);
const localDate = (date: Date) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
}).format(date);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]!));

async function signature(email: string) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(serviceKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(email.toLowerCase()));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function emailHtml(name: string, unsubscribeUrl: string) {
  const safeName = escapeHtml(name || "Pregador");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px 12px;background:#f4f1f8;font-family:Arial,Helvetica,sans-serif;color:#282332">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="600" style="width:100%;max-width:600px;background:#fff;border-radius:18px;overflow:hidden" cellspacing="0" cellpadding="0">
<tr><td style="background:#241532;padding:30px 32px;color:#fff"><div style="font-size:13px;letter-spacing:2px;color:#d9c8ee;font-weight:bold">VERBO · CAMPANHA DE DEZEMBRO</div><h1 style="font-size:27px;line-height:1.2;margin:14px 0 0">Mais recursos para preparar e compartilhar a Palavra.</h1></td></tr>
<tr><td style="padding:28px 32px 8px"><p style="font-size:16px">Olá, ${safeName}!</p><p style="font-size:15px;line-height:1.7;color:#514b59">Dezembro chegou e preparamos uma condição especial para você continuar usando o Verbo Plus. Você pode escolher entre doze meses de acesso ou um único pagamento para ter acesso vitalício.</p></td></tr>
<tr><td style="padding:12px 32px"><div style="border:1px solid #e7def1;border-radius:14px;padding:20px;text-align:center;background:#faf8fd"><div style="font-size:12px;letter-spacing:1.2px;color:#704b91;font-weight:bold">PLUS ANUAL · 12 MESES</div><div style="font-size:15px;color:#8b8293;text-decoration:line-through;margin-top:8px">De R$ 197</div><div style="font-size:42px;line-height:1.1;color:#2f1d43;font-weight:800;margin:4px 0">R$ 147</div><div style="font-size:13px;color:#6a6270">Equivale a R$ 12,25 por mês</div><a href="${ANUAL}" style="display:inline-block;background:#5b2dff;color:#fff;padding:14px 22px;text-decoration:none;border-radius:9px;font-weight:bold;margin-top:16px">QUERO O PLUS ANUAL</a></div></td></tr>
<tr><td style="padding:8px 32px 18px"><div style="border:1px solid #f0d99b;border-radius:14px;padding:20px;text-align:center;background:#fffaf0"><div style="font-size:12px;letter-spacing:1.2px;color:#91621b;font-weight:bold">PLUS VITALÍCIO · PAGAMENTO ÚNICO</div><div style="font-size:15px;color:#8b8293;text-decoration:line-through;margin-top:8px">De R$ 297</div><div style="font-size:42px;line-height:1.1;color:#2f1d43;font-weight:800;margin:4px 0">R$ 197</div><div style="font-size:13px;color:#6a6270">Sem mensalidade ou renovação</div><a href="${VITALICIO}" style="display:inline-block;background:#eabf50;color:#271b0c;padding:14px 22px;text-decoration:none;border-radius:9px;font-weight:bold;margin-top:16px">QUERO MEU VITALÍCIO</a></div></td></tr>
<tr><td style="padding:0 32px 26px"><p style="font-size:14px;line-height:1.7;color:#514b59">Os dois planos incluem os recursos do Plus: sermões ilimitados, Modo Púlpito, Bíblia integrada, acesso offline e Academia Verbo.</p><p style="font-size:14px;line-height:1.7;color:#514b59"><strong>Esta condição é válida somente até 31 de dezembro de 2026.</strong> Em 1º de janeiro de 2027, os preços regulares voltam a vigorar.</p><p style="font-size:14px;color:#514b59">Conte com o Verbo na sua caminhada de estudo e preparação da Palavra.<br><strong>Equipe Verbo</strong></p></td></tr>
<tr><td style="background:#f8f6fa;padding:18px 32px;text-align:center;font-size:11px;line-height:1.6;color:#89818f">Você recebeu este e-mail porque possui uma conta no Verbo.<br><a href="${unsubscribeUrl}" style="color:#6d28d9">Cancelar o recebimento de e-mails promocionais</a></td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req: Request) => {
  const supabase = client();
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const email = (url.searchParams.get("email") || "").trim().toLowerCase();
      const sig = url.searchParams.get("sig") || "";
      if (!email || (await signature(email)) !== sig || sig.length < 20) {
        return new Response("Link inválido ou expirado.", { status: 400 });
      }
      const actionUrl = `${BASE_URL}?email=${encodeURIComponent(email)}&sig=${encodeURIComponent(sig)}`;
      return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cancelar e-mails</title><body style="font-family:Arial;text-align:center;padding:48px 20px;color:#241532"><h1>Cancelar e-mails promocionais?</h1><p>Confirme abaixo para não receber novas ofertas do Verbo.</p><form method="POST" action="${actionUrl}"><input type="hidden" name="List-Unsubscribe" value="One-Click"><button type="submit" style="background:#5b2dff;color:#fff;border:0;border-radius:8px;padding:14px 22px;font-weight:bold">Confirmar descadastro</button></form></body></html>`, {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    if (req.method === "POST") {
      const url = new URL(req.url);
      const email = (url.searchParams.get("email") || "").trim().toLowerCase();
      const sig = url.searchParams.get("sig") || "";
      if (email && sig) {
        const payload = await req.text();
        if ((await signature(email)) !== sig || !payload.includes("List-Unsubscribe=One-Click")) {
          return new Response("Invalid unsubscribe request.", { status: 400 });
        }
        const { error } = await supabase.from("verbo_email_suppressions")
          .upsert({ email, reason: "unsubscribe_campaign_dezembro_2026" }, { onConflict: "email" });
        if (error) throw error;
        return new Response(null, { status: 204 });
      }
    }
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const token = req.headers.get("x-verbo-campaign-token") || "";
    const { data: authorized, error: authError } = await supabase.rpc("verify_verbo_december_campaign_token", { p_token: token });
    if (authError || authorized !== true) return new Response("Unauthorized", { status: 401 });

    const now = new Date();
    const today = localDate(now);
    const hour = Number(new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23"
    }).format(now));
    if (today < "2026-12-01" || today > "2026-12-31" || hour < 9 || hour >= 21) {
      return Response.json({ ok: true, skipped: true, date: today, hour });
    }

    const { data: batch, error: claimError } = await supabase.rpc("claim_verbo_december_campaign_batch", { p_limit: 10 });
    if (claimError) throw claimError;
    let sent = 0, suppressed = 0, failed = 0;
    for (const item of batch || []) {
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("id,email,full_name,plano")
        .eq("id", item.user_id).maybeSingle();
      if (profileError) throw profileError;
      if (!profile || !["gratuito", "fundador", "essencial"].includes(profile.plano) ||
          (profile.email || "").toLowerCase() !== item.email.toLowerCase()) {
        await supabase.from("verbo_december_campaign_sends")
          .update({ status: "suppressed", error: "Plano ou e-mail não elegível no momento do envio." }).eq("id", item.id);
        suppressed++;
        continue;
      }
      const { data: blocked } = await supabase.from("verbo_email_suppressions")
        .select("email").eq("email", item.email.toLowerCase()).maybeSingle();
      if (blocked) {
        await supabase.from("verbo_december_campaign_sends")
          .update({ status: "suppressed", error: "Contato descadastrado." }).eq("id", item.id);
        suppressed++;
        continue;
      }

      const sig = await signature(item.email);
      const unsubscribeUrl = `${BASE_URL}?email=${encodeURIComponent(item.email.toLowerCase())}&sig=${encodeURIComponent(sig)}`;
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "Verbo <contato@appverbo.com.br>",
          to: [item.email],
          subject: "Condição especial de dezembro: Plus Anual por R$ 147 e Vitalício por R$ 197",
          html: emailHtml(profile.full_name?.trim().split(" ")[0] || "Pregador", unsubscribeUrl),
          headers: { "List-Unsubscribe": `<${unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
          tags: [
            { name: "campaign", value: "dezembro-2026" },
            { name: "category", value: "promocao" },
            { name: "user_id", value: item.user_id },
            { name: "step", value: item.step || "abertura" }
          ]
        })
      });
      const body = await response.text();
      if (!response.ok) {
        if (response.status === 429) {
          await supabase.from("verbo_december_campaign_sends")
            .update({ status: "queued", reserved_at: null, error: "Resend rate limit; tentativa adiada." }).eq("id", item.id);
          failed++;
          break;
        }
        if (/suppressed|unsubscribe|complaint|bounce/i.test(body)) {
          await supabase.from("verbo_december_campaign_sends")
            .update({ status: "suppressed", error: body.slice(0, 1000) }).eq("id", item.id);
          suppressed++;
          continue;
        }
        await supabase.from("verbo_december_campaign_sends")
          .update({ status: "failed", error: body.slice(0, 1000) }).eq("id", item.id);
        failed++;
        continue;
      }
      let resendId: string | null = null;
      try { resendId = JSON.parse(body).id || null; } catch { /* response id unavailable */ }
      if (resendId) {
        const { data: campaign } = await supabase.from("verbo_email_campaigns").select("id").eq("campaign_key", "dezembro-2026").maybeSingle();
        if (campaign?.id) {
          const { error: analyticsError } = await supabase.from("verbo_email_messages").upsert({
            campaign_id: campaign.id, user_id: item.user_id, recipient_email: item.email.toLowerCase(),
            resend_id: resendId, subject: "Condição especial de dezembro: Plus Anual por R$ 147 e Vitalício por R$ 197",
            status: "sent", sent_at: new Date().toISOString(), source_function: "verbo-december-campaign",
            metadata: { step: item.step || "abertura", legacy_send_id: item.id }
          }, { onConflict: "resend_id", ignoreDuplicates: true });
          if (analyticsError) console.error("[EmailAnalytics] Falha ao registrar envio:", analyticsError);
        }
      }
      const { error: updateError } = await supabase.from("verbo_december_campaign_sends")
        .update({ status: "sent", sent_at: new Date().toISOString(), resend_id: resendId, error: null }).eq("id", item.id);
      if (updateError) {
        console.error("Email accepted by Resend but send record update failed", item.id, updateError);
      } else sent++;
      await new Promise(resolve => setTimeout(resolve, 250));
    }

    const { count: sentToday } = await supabase.from("verbo_december_campaign_sends")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent").gte("sent_at", new Date(`${today}T00:00:00-03:00`).toISOString());
    return Response.json({ ok: true, date: today, claimed: batch?.length || 0, sent, suppressed, failed, sent_today: sentToday || 0, daily_limit: 60 });
  } catch (error) {
    console.error("verbo-december-campaign", error);
    return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
});