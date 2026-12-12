import React, { useEffect, useRef, useState } from 'react';
import { X, Zap, CheckCircle2, GraduationCap, ShieldCheck } from 'lucide-react';
import { usePlano } from '../hooks/usePlano';
import { CHECKOUT_PLUS } from '../constants/checkout';
import { supabase } from '../supabaseClient';

const VARIANTE = 'plus_mensal_47_abertura';
const ATRASO_EXIBICAO_MS = 6500;
const STORAGE_VITALICIO_KEY = 'verbo-vitalicio-197-dezembro-2026-v1';
const INTERVALO_DIARIO_MS = 24 * 60 * 60 * 1000;
const FIM_CAMPANHA_VITALICIO = new Date('2027-01-01T00:00:00-03:00').getTime();

export default function PlusMensalModal({ session, acquisitionModalAberto = false, vitalicioModalAberto = false }) {
  const { plano, loading } = usePlano();
  const [aberto, setAberto] = useState(false);
  const tentativaAberturaRef = useRef(false);

  const registrarEvento = (acao) => {
    const userId = session?.user?.id;
    if (!userId) return;
    supabase.from('eventos_modal_upgrade')
      .insert({ user_id: userId, acao, variante: VARIANTE })
      .then(({ error }) => {
        if (error) console.warn('[Verbo Plus mensal] Falha ao registrar evento:', error.message);
      });
  };

  useEffect(() => {
    if (!session?.user?.id || loading || plano === 'plus' || tentativaAberturaRef.current) return undefined;
    if (acquisitionModalAberto) return undefined;
    if (vitalicioModalAberto) {
      tentativaAberturaRef.current = true;
      return undefined;
    }

    const timer = window.setTimeout(() => {
      tentativaAberturaRef.current = true;
      if (document.visibilityState !== 'visible') return;

      // O vitalício tem prioridade quando sua janela de 24h está liberada.
      if (Date.now() < FIM_CAMPANHA_VITALICIO) {
        try {
          const chave = `${STORAGE_VITALICIO_KEY}-${session.user.id}`;
          const estado = JSON.parse(localStorage.getItem(chave) || 'null');
          const ultimaExibicao = Number(estado?.ultimaExibicao || 0);
          if (!ultimaExibicao || Date.now() - ultimaExibicao >= INTERVALO_DIARIO_MS) return;
        } catch {
          return; // Em caso de falha no armazenamento, preserva a prioridade do vitalício.
        }
      }

      setAberto(true);
      registrarEvento('exibido');
    }, ATRASO_EXIBICAO_MS);

    return () => window.clearTimeout(timer);
  }, [session?.user?.id, plano, loading, acquisitionModalAberto, vitalicioModalAberto]);

  const fechar = () => {
    registrarEvento('dispensou');
    setAberto(false);
  };

  const abrirCheckout = () => {
    registrarEvento('clicou_plus');
    if (!CHECKOUT_PLUS) {
      window.location.assign('/upgrade');
      return;
    }
    const email = session?.user?.email;
    const url = email ? `${CHECKOUT_PLUS}${CHECKOUT_PLUS.includes('?') ? '&' : '?'}email=${encodeURIComponent(email)}` : CHECKOUT_PLUS;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (!aberto || loading || !session?.user?.id || acquisitionModalAberto || vitalicioModalAberto || plano === 'plus') return null;

  const beneficios = [
    'Sermões ilimitados no editor',
    'Acesso a todos os cursos da Academia Verbo',
    'Importação de sermões em PDF e DOCX',
    'Modo Púlpito completo e acesso offline',
  ];

  return (
    <div className="fixed inset-0 z-[250] flex items-center justify-center overflow-y-auto bg-slate-950/75 px-3 py-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="plus-mensal-47-title" onMouseDown={(event) => { if (event.target === event.currentTarget) fechar(); }}>
      <div className="relative my-auto max-h-[calc(100dvh-24px)] w-full max-w-[420px] overflow-y-auto rounded-[22px] border border-white/10 bg-[#171123] text-white shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <button type="button" onClick={fechar} aria-label="Fechar oferta" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"><X size={18} /></button>
        <div className="bg-gradient-to-br from-[#6D28D9] via-[#5B2DFF] to-[#3A1DB8] px-5 pb-5 pt-7 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/15"><Zap size={23} fill="currentColor" /></div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-violet-200">VERBO PLUS</p>
          <h2 id="plus-mensal-47-title" className="mt-2 text-[27px] font-black leading-tight">Pregue melhor. Vá mais longe.</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-violet-100/90">Desbloqueie todos os recursos do Verbo e tenha mais liberdade para preparar suas mensagens.</p>
        </div>
        <div className="space-y-4 px-4 py-5 sm:px-5">
          <div className="rounded-2xl border border-violet-300/40 bg-gradient-to-br from-violet-300/15 to-purple-500/10 p-5 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-200">ASSINATURA VERBO PLUS</p>
            <p className="mt-2 text-5xl font-black tracking-tight">R$ 47</p>
            <p className="mt-1 text-xs text-violet-100/90">por mês · cancele quando quiser</p>
            <button type="button" onClick={abrirCheckout} className="mt-4 w-full rounded-xl bg-white px-4 py-3.5 text-sm font-black text-[#4C1D95] shadow-lg transition hover:bg-violet-50 active:scale-[0.99]">QUERO SER PLUS</button>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-3 flex items-center gap-2"><ShieldCheck size={18} className="text-violet-300" /><p className="text-sm font-bold">Tudo o que você precisa para preparar suas mensagens</p></div>
            <ul className="space-y-2">
              {beneficios.map((item) => <li key={item} className="flex items-start gap-2 text-xs leading-snug text-violet-50/90"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-violet-300" /><span>{item}</span></li>)}
            </ul>
            <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"><GraduationCap size={17} className="text-violet-300" /><p className="text-xs text-violet-100/85">Todos os cursos da Academia Verbo incluídos.</p></div>
          </div>
          <p className="text-center text-[10px] leading-relaxed text-violet-200/70">Assinatura mensal de R$ 47. Consulte as condições no checkout.</p>
          <button type="button" onClick={fechar} className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-violet-200/70 transition hover:text-white">Agora não</button>
        </div>
      </div>
    </div>
  );
}
