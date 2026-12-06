import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const supabaseServiceRoleKey = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY"
);
const resendApiKey = Deno.env.get("RESEND_API_KEY");

const LIMITE_POR_EXECUCAO = 20;
const LIMITE_DIARIO = 90;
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
    // ==========================================================
    // VALIDAÇÃO DAS CONFIGURAÇÕES
    // ==========================================================

    if (!supabaseUrl) {
      throw new Error("SUPABASE_URL não configurada");
    }

    if (!supabaseServiceRoleKey) {
      throw new Error(
        "SUPABASE_SERVICE_ROLE_KEY não configurada"
      );
    }

    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY não configurada");
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseServiceRoleKey
    );

    // ==========================================================
    // INÍCIO DO DIA — HORÁRIO DE BRASÍLIA
    // ==========================================================

    const agora = new Date();

    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    const dataBrasil = formatter.format(agora);

    const inicioDoDia = new Date(
      `${dataBrasil}T00:00:00-03:00`
    );

    console.log(
      "Início do dia:",
      inicioDoDia.toISOString()
    );

    // ==========================================================
    // CONTAGEM DE E-MAILS ENVIADOS HOJE
    // ==========================================================

    const contagemHoje = await supabase
      .from("profiles")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("email_teologia_5d_enviado", true)
      .gte(
        "email_teologia_5d_enviado_em",
        inicioDoDia.toISOString()
      );

    if (contagemHoje.error) {
      throw new Error(
        `Erro contando envios do dia: ${contagemHoje.error.message}`
      );
    }

    const enviadosHoje = contagemHoje.count || 0;

    console.log(
      `Envios hoje: ${enviadosHoje}/${LIMITE_DIARIO}`
    );

    // ==========================================================
    // LIMITE DIÁRIO
    // ==========================================================

    if (enviadosHoje >= LIMITE_DIARIO) {
      console.log(
        "Limite diário de 90 mensagens atingido."
      );

      return new Response(
        JSON.stringify({
          sucesso: true,
          encontrados: 0,
          enviados: 0,
          enviados_hoje: enviadosHoje,
          limite_diario: LIMITE_DIARIO,
          limite_atingido: true,
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }

    // ==========================================================
    // DEFINE QUANTOS PODEMOS ENVIAR NESTA EXECUÇÃO
    // ==========================================================

    const restanteHoje =
      LIMITE_DIARIO - enviadosHoje;

    const limiteExecucao = Math.min(
      LIMITE_POR_EXECUCAO,
      restanteHoje
    );

    console.log(
      `Limite desta execução: ${limiteExecucao}`
    );

    // ==========================================================
    // USUÁRIOS COM 5 DIAS OU MAIS
    // ==========================================================

    const dataLimite = new Date(
      Date.now() - 5 * 24 * 60 * 60 * 1000
    ).toISOString();

    console.log(
      "Data limite:",
      dataLimite
    );

    const resultado = await supabase
      .from("profiles")
      .select(
        "id, email, full_name, plano, created_at"
      )
      .eq("plano", "gratuito")
      .eq("email_teologia_5d_enviado", false)
      .lte("created_at", dataLimite)
      .order("created_at", {
        ascending: true,
      })
      .limit(limiteExecucao);

    if (resultado.error) {
      throw new Error(
        `Erro Supabase: ${resultado.error.message}`
      );
    }

    const usuarios = resultado.data || [];

    console.log(
      `Usuários encontrados: ${usuarios.length}`
    );

    let enviados = 0;
    let erros = 0;
    let rateLimit = false;

    // ==========================================================
    // ENVIO
    // ==========================================================

    for (const usuario of usuarios) {

      if (!usuario.email) {
        console.log(
          `Usuário ${usuario.id} não possui e-mail.`
        );

        erros++;
        continue;
      }

      try {

        const nome =
          usuario.full_name
            ?.trim()
            ?.split(" ")[0] ||
          "Pregador";

        console.log(
          `Enviando e-mail de 5 dias para ${usuario.email}`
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
              from:
                "contato <contato@appverbo.com.br>",

              to: [usuario.email],

              subject:
                "Você já percebeu isso em Gênesis 3?",
              tags: [{ name: "campaign", value: "teologia-5d" }, { name: "category", value: "educacao" }, { name: "user_id", value: usuario.id }],

              html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
</head>

<body style="
  margin:0;
  padding:0;
  background:#f5f5f5;
  font-family:Arial,Helvetica,sans-serif;
  color:#222;
">

  <div style="
    max-width:600px;
    margin:0 auto;
    padding:40px 20px;
  ">

    <div style="
      background:#ffffff;
      border-radius:12px;
      padding:32px;
    ">

      <h1 style="
        font-size:26px;
        margin-top:0;
      ">
        Olá, ${nome}!
      </h1>

      <p>
        Existe uma expressão muito interessante usada pelos
        cristãos para falar de uma promessa que aparece logo
        no começo da Bíblia:
        <strong>Protoevangelho</strong>.
      </p>

      <p>
        A palavra significa literalmente
        <strong>“primeiro evangelho”</strong>.
      </p>

      <p>
        Ela está relacionada a Gênesis 3:15, quando, depois da
        queda, Deus anuncia que viria um descendente da mulher
        que esmagaria a cabeça da serpente.
      </p>

      <p>
        É uma promessa feita quando tudo parecia ter dado errado.
      </p>

      <p>
        O pecado entrou no mundo.
        O homem se escondeu.
        A criação foi afetada.
        Mas Deus já estava anunciando que a história não terminaria ali.
      </p>

      <p>
        E esse detalhe é apenas o começo.
      </p>

      <p>
        Quando você começa a estudar teologia de forma mais profunda,
        percebe que a Bíblia não é uma coleção de histórias isoladas.
        Existe uma grande história atravessando as Escrituras e
        apontando para Cristo.
      </p>

      <p>
        É justamente esse tipo de conhecimento que queremos ajudar
        você a desenvolver dentro do <strong>Verbo Plus</strong>.
      </p>

      <p>
        No Plus você encontra conteúdos para fortalecer sua base
        bíblica, aprofundar sua teologia, melhorar sua pregação
        e crescer no discipulado.
      </p>

      <p>
        Além dos conteúdos da Academia Verbo, você também tem:
      </p>

      <p>
        ✓ Sermões ilimitados<br>
        ✓ Acesso offline aos seus sermões<br>
        ✓ Novidades e atualizações em primeira mão<br>
        ✓ Acesso aos novos cursos e treinamentos<br>
        ✓ E muito mais
      </p>

      <p>
        Se você quer continuar crescendo no conhecimento da Palavra,
        vale a pena conhecer o que existe dentro do Verbo Plus.
      </p>

      <p style="margin-top:30px;">
        <a
          href="https://appverbo.com.br/upgrade"
          style="
            display:inline-block;
            padding:13px 22px;
            background:#5B2DFF;
            color:#ffffff;
            text-decoration:none;
            border-radius:8px;
            font-weight:bold;
          "
        >
          Conhecer o Verbo Plus
        </a>
      </p>

      <p style="
        margin-top:30px;
        color:#666;
      ">
        Continue estudando.<br>
        Continue pregando.<br>
        Continue crescendo na Palavra.
      </p>

    </div>

  </div>

</body>
</html>
              `,
            }),
          }
        );

        const respostaTexto =
          await resposta.text();

        console.log(
          `Resend ${usuario.email}:`,
          resposta.status,
          respostaTexto
        );

        // ======================================================
        // RATE LIMIT DO RESEND
        // ======================================================

        if (resposta.status === 429) {

          console.error(
            "Rate limit do Resend atingido."
          );

          rateLimit = true;

          break;
        }

        // ======================================================
        // ERRO NO ENVIO
        // ======================================================

        if (!resposta.ok) {

          erros++;

          continue;
        }

        // ======================================================
        // MARCA COMO ENVIADO
        // ======================================================

        let resendId: string | null = null;
        try { resendId = JSON.parse(respostaTexto).id || null; } catch { /* resposta sem id */ }
        await registrarEnvio(supabase, usuario, resendId, "Você já percebeu isso em Gênesis 3?", "teologia-5d", "educacao", "email-teologia-5d");

        const updateResult = await supabase
          .from("profiles")
          .update({
            email_teologia_5d_enviado: true,
            email_teologia_5d_enviado_em:
              new Date().toISOString(),
          })
          .eq("id", usuario.id)
          .eq(
            "email_teologia_5d_enviado",
            false
          );

        if (updateResult.error) {

          console.error(
            `Erro atualizando ${usuario.email}:`,
            updateResult.error.message
          );

          erros++;

          continue;
        }

        enviados++;

        console.log(
          `E-mail marcado como enviado: ${usuario.email}`
        );

        await esperar(
          INTERVALO_ENTRE_ENVIOS_MS
        );

      } catch (erroUsuario) {

        console.error(
          `Erro processando ${usuario.email}:`,
          erroUsuario
        );

        erros++;
      }
    }

    // ==========================================================
    // RESULTADO
    // ==========================================================

    return new Response(
      JSON.stringify({
        sucesso: true,
        encontrados: usuarios.length,
        enviados,
        enviados_hoje:
          enviadosHoje + enviados,
        restante_hoje:
          Math.max(
            0,
            LIMITE_DIARIO -
              (enviadosHoje + enviados)
          ),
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