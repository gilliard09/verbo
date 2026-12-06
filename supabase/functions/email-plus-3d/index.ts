import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const resendApiKey = Deno.env.get("RESEND_API_KEY");

const LIMITE_POR_EXECUCAO = 20;
const INTERVALO_ENTRE_ENVIOS_MS = 200;

const esperar = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));
async function registrarEnvio(supabase: any, usuario: any, resendId: string | null, subject: string, campaignKey: string, category: string, source: string) {
  if (!resendId || !usuario?.email) return;
  const { data: campaign, error: campaignError } = await supabase.from("verbo_email_campaigns").select("id").eq("campaign_key", campaignKey).maybeSingle();
  if (campaignError || !campaign?.id) { console.error("[EmailAnalytics] Campanha não encontrada:", campaignKey, campaignError); return; }
  const { error } = await supabase.from("verbo_email_messages").upsert({
    campaign_id: campaign.id, user_id: usuario.id, recipient_email: usuario.email.toLowerCase(),
    resend_id: resendId, subject, status: "sent", sent_at: new Date().toISOString(),
    source_function: source, metadata: { category }
  }, { onConflict: "resend_id", ignoreDuplicates: true });
  if (error) console.error("[EmailAnalytics] Falha ao registrar envio:", error);
}


Deno.serve(async () => {
  try {
    if (!supabaseUrl) {
      throw new Error("SUPABASE_URL não configurada");
    }

    if (!supabaseServiceRoleKey) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY não configurada");
    }

    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY não configurada");
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseServiceRoleKey
    );

    const dataLimite = new Date(
      Date.now() - 3 * 24 * 60 * 60 * 1000
    ).toISOString();

    console.log("Data limite:", dataLimite);

    const resultado = await supabase
      .from("profiles")
      .select("id, email, full_name, plano, created_at")
      .eq("plano", "gratuito")
      .eq("email_plus_3d_enviado", false)
      .lte("created_at", dataLimite)
      .order("created_at", { ascending: true })
      .limit(LIMITE_POR_EXECUCAO);

    if (resultado.error) {
      throw new Error(
        `Erro Supabase: ${resultado.error.message}`
      );
    }

    const usuarios = resultado.data || [];

    console.log(
      `Usuários encontrados nesta execução: ${usuarios.length}`
    );

    let enviados = 0;
    let erros = 0;
    let rateLimit = false;

    for (const usuario of usuarios) {

      if (!usuario.email) {
        console.log(
          `Usuário ${usuario.id} não possui e-mail`
        );

        erros++;
        continue;
      }

      try {
        const nome =
          usuario.full_name?.trim()?.split(" ")[0] ||
          "Pregador";

        console.log(
          `Enviando e-mail para ${usuario.email}`
        );

        const resposta = await fetch(
          "https://api.resend.com/emails",
          {
            method: "POST",

            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              "Content-Type": "application/json",
            },

            body: JSON.stringify({
              from: "contato <contato@appverbo.com.br>",

              to: [usuario.email],

              subject:
                "Você já conhece o Verbo Plus?",
              tags: [{ name: "campaign", value: "plus-3d" }, { name: "category", value: "conversao" }, { name: "user_id", value: usuario.id }],

              html: `
                <h1>Olá, ${nome}!</h1>

                <p>
                  Você já está há alguns dias usando o Verbo.
                </p>

                <p>
                  Criamos um espaço dentro do Verbo para ajudar você
                  a conhecer mais a Palavra, desenvolver sua teologia,
                  melhorar sua pregação e crescer no discipulado.
                  No Verbo Plus, você encontra:
                </p>

                <p>
                  🎓 TEOLOGIA FUNDAMENTAL
                  <br>
                  Construa uma base sólida para compreender as principais
                  verdades da fé cristã.
                  <br><br>

                  🎙 MÉTODO PREGAÇÃO IMPACTANTE
                  <br>
                  Aprenda a estruturar e desenvolver mensagens bíblicas
                  com clareza, profundidade e aplicação.
                  <br><br>

                  📖 NOVO TESTAMENTO EXPLICADO
                  <br>
                  Uma jornada de estudo pelas cartas e escritos do
                  Novo Testamento.
                  <br><br>

                  🤝 DISCIPULADO CRISTÃO
                  <br>
                  Aprenda os fundamentos necessários para crescer e
                  ajudar outras pessoas a crescerem na fé.
                  <br><br>

                  E o Plus não para por aí. Com seu acesso, você também tem:
                  <br><br>

                  ✓ Sermões ilimitados
                  <br>
                  ✓ Acesso offline aos seus sermões
                  <br>
                  ✓ Novidades e atualizações do Verbo em primeira mão
                  <br>
                  ✓ Acesso a todos os novos cursos e treinamentos
                  lançados na Academia Verbo
                  <br>
                  ✓ E muito mais
                  <br><br>

                  Tudo isso dentro do Verbo, em um único lugar.
                  <br><br>

                  Agora chegou a hora de conhecer tudo o que ele pode oferecer.
                </p>

                <p>
                  <a href="https://appverbo.com.br/upgrade">
                    Conhecer o Verbo Plus
                  </a>
                </p>

                <p>
                  Seu próximo passo na Palavra começa hoje!
                </p>
              `,
            }),
          }
        );

        const respostaTexto = await resposta.text();

        console.log(
          `Resend ${usuario.email}:`,
          resposta.status,
          respostaTexto
        );

        // Rate limit do Resend
        if (resposta.status === 429) {
          console.error(
            "Rate limit do Resend atingido. Encerrando esta execução."
          );

          rateLimit = true;
          break;
        }

        if (!resposta.ok) {
          erros++;
          continue;
        }

        let resendId: string | null = null;
        try { resendId = JSON.parse(respostaTexto).id || null; } catch { /* resposta sem id */ }
        await registrarEnvio(supabase, usuario, resendId, "Você já conhece o Verbo Plus?", "plus-3d", "conversao", "email-plus-3d");

        const updateResult = await supabase
          .from("profiles")
          .update({
            email_plus_3d_enviado: true,
          })
          .eq("id", usuario.id)
          .eq("email_plus_3d_enviado", false);

        if (updateResult.error) {
          console.error(
            `Erro atualizando ${usuario.email}:`,
            updateResult.error.message
          );

          erros++;
          continue;
        }

        enviados++;

        // Mantém o envio abaixo do limite do Resend
        await esperar(INTERVALO_ENTRE_ENVIOS_MS);

      } catch (erroUsuario) {

        console.error(
          `Erro processando ${usuario.email}:`,
          erroUsuario
        );

        erros++;
      }
    }

    return new Response(
      JSON.stringify({
        sucesso: true,
        encontrados: usuarios.length,
        enviados,
        erros,
        rate_limit: rateLimit,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

  } catch (erro) {

    console.error(
      "ERRO GERAL DA FUNÇÃO:",
      erro
    );

    return new Response(
      JSON.stringify({
        sucesso: false,
        erro:
          erro instanceof Error
            ? erro.message
            : String(erro),
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }
});