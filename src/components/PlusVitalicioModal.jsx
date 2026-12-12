import React, { useEffect, useState } from 'react';
import { X, Zap, CheckCircle2, ShieldCheck, GraduationCap, CreditCard } from 'lucide-react';
import { usePlano } from '../hooks/usePlano';
import { supabase } from '../supabaseClient';

const CAMPANHA_ATIVA = true;
const FIM_CAMPANHA = new Date('2027-01-01T00:00:00-03:00').getTime();
const CHECKOUT_VITALICIO = 'https://pay.cakto.com.br/3yyzu7n';
const STORAGE_KEY = 'verbo-vitalicio-197-dezembro-2026-v1';
const INTERVALO_DIARIO_MS = 24 * 60 * 60 * 1000;
const VARIANTE = 'vitalicio_197_dezembro_2026';

export default function PlusVitalicioModal({ session, outroModalAberto = false, onOpenChange }) {
  const { plano, loading } = usePlano();
  const [aberto, setAberto] = useState(false);

  const registrarEvento = (acao) => {
    const userId = session?.user?.id;
    if (!userId) return;
    supabase.from('eventos_modal_upgrade')
      .insert({ user_id: userId, acao, variante: VARIANTE })
      .then(({ error }) => {
        if (error) console.warn('Não foi possível registrar evento da campanha:', error.message);
      });
  };

  useEffect(() => {
    if (!CAMPANHA_ATIVA || !session?.user?.id || loading || outroModalAberto || Date.now() >= FIM_CAMPANHA) {
      setAberto(false);
      onOpenChange?.(false);
      return undefined;
    }
    if (!['gratuito', 'fundador', 'essencial'].includes(plano)) {
      setAberto(false);
      onOpenChange?.(false);
      return undefined;
    }

    let cancelado = false;
    const mostrar = () => {
      try {
        const agora = Date.now();
        const chave = `${STORAGE_KEY}-${session.user.id}`;
        const estado = JSON.parse(localStorage.getItem(chave) || 'null');
        if (estado?.ultimaExibicao && agora - estado.ultimaExibicao < INTERVALO_DIARIO_MS) {
          setAberto(false);
          onOpenChange?.(false);
          return;
        }
        localStorage.setItem(chave, JSON.stringify({ ultimaExibicao: agora }));
        setAberto(true);
        onOpenChange?.(true);
        registrarEvento('exibido');
      } catch {
        setAberto(true);
        onOpenChange?.(true);
        registrarEvento('exibido');
      }
    };

    const timer = window.setTimeout(() => {
      if (!cancelado) mostrar();
    }, 5000);

    let expiryTimer;
    const verificarFim = () => {
      const restante = FIM_CAMPANHA - Date.now();
      if (restante <= 0) { setAberto(false); onOpenChange?.(false); }
      else expiryTimer = window.setTimeout(verificarFim, Math.min(restante, 24 * 60 * 60 * 1000));
    };
    verificarFim();

    return () => {
      cancelado = true;
      window.clearTimeout(timer);
      window.clearTimeout(expiryTimer);
    };
  }, [session?.user?.id, plano, loading, outroModalAberto, onOpenChange]);

  const fechar = () => {
    registrarEvento('dispensou');
    setAberto(false);
    onOpenChange?.(false);
  };

  const abrirCheckout = () => {
    registrarEvento('clicou_vitalicio');
    window.open(CHECKOUT_VITALICIO, '_blank', 'noopener,noreferrer');
  };

  if (!aberto || loading || !session?.user?.id || outroModalAberto) return null;

  const beneficios = [
    'Sermões ilimitados no editor',
    'Formatação e salvamento automático',
    'Modo Púlpito com leitura em tela cheia',
    'Bíblia integrada ao editor',
    'Acesso offline aos sermões salvos',
    'Acesso a todos os cursos da Academia Verbo',
    'Recursos e atualizações do Plus enquanto a plataforma estiver ativa',
  ];

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center overflow-y-auto bg-slate-950/75 px-3 py-4 backdrop-blur-sm sm:px-4" role="dialog" aria-modal="true" aria-labelledby="vitalicio-197-title" onMouseDown={(event) => { if (event.target === event.currentTarget) fechar(); }}>
      <div className="relative my-auto max-h-[calc(100dvh-24px)] w-full max-w-[420px] overflow-y-auto rounded-[22px] border border-white/10 bg-[#171123] text-white shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <button type="button" onClick={fechar} aria-label="Fechar oferta" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"><X size={18} /></button>

        <div className="bg-gradient-to-br from-[#6D28D9] via-[#5B2DFF] to-[#3A1DB8] px-5 pb-5 pt-7 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/15"><Zap size={23} fill="currentColor" /></div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">CONDIÇÃO ESPECIAL DE DEZEMBRO</p>
          <h2 id="vitalicio-197-title" className="mt-2 text-[27px] font-black leading-tight">O Verbo é seu. Para sempre.</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-violet-100/90">Tenha todos os recursos do Verbo Plus sem mensalidade e sem renovação.</p>
        </div>

        <div className="space-y-4 px-4 py-5 sm:px-5">
          <div className="rounded-2xl border border-amber-300/50 bg-gradient-to-br from-amber-300/15 to-orange-500/10 p-5 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-200">VERBO PLUS VITALÍCIO</p>
            <p className="mt-2 text-5xl font-black tracking-tight">R$ 197</p>
            <p className="mt-1 text-xs text-amber-100/90">Pagamento único · acesso vitalício</p>
            <button type="button" onClick={abrirCheckout} className="mt-4 w-full rounded-xl bg-amber-300 px-4 py-3.5 text-sm font-black text-[#27143d] shadow-lg transition hover:bg-amber-200 active:scale-[0.99]">QUERO MEU VERBO VITALÍCIO</button>
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-white/10 bg-black/15 p-3 text-left">
              <CreditCard size={18} className="mt-0.5 shrink-0 text-amber-200" />
              <p className="text-xs leading-relaxed text-violet-50/95"><strong className="text-white">Não tem R$ 197 de limite?</strong> Com o Parcelamento Inteligente da Cakto, você paga a primeira parcela hoje e as demais mês a mês no mesmo cartão, sem juros. Consulte as condições no checkout.</p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2"><ShieldCheck size={18} className="text-violet-300" /><p className="text-sm font-bold">Tudo do Plus para preparar suas mensagens</p></div>
            <ul className="space-y-2">{beneficios.map((item) => <li key={item} className="flex items-start gap-2 text-xs leading-snug text-violet-50/90"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-violet-300" /><span>{item}</span></li>)}</ul>
            <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"><GraduationCap size={17} className="text-violet-300" /><p className="text-xs text-violet-100/85">Academia Verbo e cursos incluídos no Plus.</p></div>
          </div>

          <p className="text-center text-[10px] leading-relaxed text-violet-200/70">Condição especial válida até 31/12/2026. Confira os detalhes e as condições de pagamento no checkout da Cakto.</p>
          <button type="button" onClick={fechar} className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-violet-200/70 transition hover:text-white">Agora não</button>
        </div>
      </div>
    </div>
  );
}
