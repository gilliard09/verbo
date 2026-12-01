import React, { useEffect, useState } from 'react';
import { X, Zap, CheckCircle2, ShieldCheck, GraduationCap } from 'lucide-react';
import { usePlano } from '../hooks/usePlano';
import { supabase } from '../supabaseClient';

const CAMPANHA_ATIVA = true;
const FIM_CAMPANHA = new Date('2027-01-01T00:00:00-03:00').getTime();
const CHECKOUT_ANUAL = 'https://pay.cakto.com.br/3yyzu7n_1397670';
const CHECKOUT_VITALICIO = 'https://pay.cakto.com.br/c8f54qd_1397664';
const STORAGE_KEY = 'verbo-campanha-dezembro-2026';
const INTERVALO_DIARIO_MS = 24 * 60 * 60 * 1000;

export default function PlusVitalicioModal({ session, outroModalAberto = false }) {
  const { plano, loading } = usePlano();
  const [aberto, setAberto] = useState(false);

  const registrarEvento = (acao) => {
    const userId = session?.user?.id;
    if (!userId) return;
    supabase.from('eventos_modal_upgrade')
      .insert({ user_id: userId, acao, variante: 'dezembro_2026' })
      .then(({ error }) => {
        if (error) console.warn('Não foi possível registrar evento da campanha:', error.message);
      });
  };

  useEffect(() => {
    if (!CAMPANHA_ATIVA || !session?.user?.id || loading || outroModalAberto || Date.now() >= FIM_CAMPANHA) {
      setAberto(false);
      return undefined;
    }
    if (!['gratuito', 'fundador', 'essencial'].includes(plano)) {
      setAberto(false);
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
          return;
        }
        localStorage.setItem(chave, JSON.stringify({ ultimaExibicao: agora }));
        setAberto(true);
        registrarEvento('exibido');
      } catch {
        setAberto(true);
        registrarEvento('exibido');
      }
    };
    const timer = window.setTimeout(() => { if (!cancelado) mostrar(); }, 10000);
    let expiryTimer;
    const verificarFim = () => {
      const restante = FIM_CAMPANHA - Date.now();
      if (restante <= 0) setAberto(false);
      else expiryTimer = window.setTimeout(verificarFim, Math.min(restante, 24 * 60 * 60 * 1000));
    };
    verificarFim();
    return () => { cancelado = true; window.clearTimeout(timer); window.clearTimeout(expiryTimer); };
  }, [session?.user?.id, plano, loading, outroModalAberto]);

  const fechar = () => {
    registrarEvento('dispensou');
    setAberto(false);
  };
  const abrirCheckout = (tipo) => {
    registrarEvento(tipo === 'anual' ? 'clicou_anual' : 'clicou_vitalicio');
    window.open(tipo === 'anual' ? CHECKOUT_ANUAL : CHECKOUT_VITALICIO, '_blank', 'noopener,noreferrer');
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
    <div className="fixed inset-0 z-[250] flex items-center justify-center overflow-y-auto bg-slate-950/70 px-3 py-4 backdrop-blur-sm sm:px-4" role="dialog" aria-modal="true" aria-labelledby="dezembro-campanha-title" onMouseDown={(event) => { if (event.target === event.currentTarget) fechar(); }}>
      <div className="relative my-auto max-h-[calc(100dvh-24px)] w-full max-w-[420px] overflow-y-auto rounded-[22px] border border-white/10 bg-[#171123] text-white shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <button type="button" onClick={fechar} aria-label="Fechar oferta" className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20"><X size={18} /></button>
        <div className="bg-gradient-to-br from-[#6D28D9] via-[#5B2DFF] to-[#3A1DB8] px-5 pb-5 pt-6 text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-white/15"><Zap size={22} fill="currentColor" /></div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-200">CONDIÇÃO ESPECIAL DE DEZEMBRO</p>
          <h2 id="dezembro-campanha-title" className="mt-2 text-2xl font-black leading-tight">Seu próximo passo com o Verbo Plus</h2>
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-violet-100/85">Escolha como deseja continuar usando todos os recursos do Verbo Plus.</p>
        </div>
        <div className="space-y-3 px-4 py-4 sm:px-5">
          <div className="rounded-2xl border border-violet-300/30 bg-white/[0.05] p-4 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-200">PLUS ANUAL · 12 MESES</p>
            <p className="mt-1 text-sm text-violet-200/70 line-through">R$ 197</p>
            <p className="text-4xl font-black">R$ 147</p>
            <p className="mt-1 text-xs text-violet-100/75">Pagamento anual · equivale a R$ 12,25 por mês</p>
            <button type="button" onClick={() => abrirCheckout('anual')} className="mt-3 w-full rounded-xl bg-white px-4 py-3 text-sm font-black text-[#4B267B] transition hover:bg-violet-100">QUERO O PLUS ANUAL</button>
          </div>
          <div className="rounded-2xl border border-amber-300/50 bg-gradient-to-br from-amber-300/15 to-orange-500/10 p-4 text-center">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-200">PLUS VITALÍCIO · PAGAMENTO ÚNICO</p>
            <p className="mt-1 text-sm text-violet-200/70 line-through">R$ 297</p>
            <p className="text-4xl font-black">R$ 197</p>
            <p className="mt-1 text-xs text-amber-100">Sem mensalidade ou renovação</p>
            <button type="button" onClick={() => abrirCheckout('vitalicio')} className="mt-3 w-full rounded-xl bg-amber-300 px-4 py-3 text-sm font-black text-[#27143d] transition hover:bg-amber-200">QUERO MEU ACESSO VITALÍCIO</button>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <div className="mb-2 flex items-center gap-2"><ShieldCheck size={17} className="text-violet-300" /><p className="text-xs font-bold">Tudo do Plus para preparar suas mensagens</p></div>
            <ul className="space-y-1.5">{beneficios.map((item) => <li key={item} className="flex items-start gap-2 text-xs leading-snug text-violet-50/90"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-violet-300" /><span>{item}</span></li>)}</ul>
            <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3"><GraduationCap size={17} className="text-violet-300" /><p className="text-xs text-violet-100/85">Academia Verbo e cursos incluídos no Plus.</p></div>
          </div>
          <p className="text-center text-[10px] leading-relaxed text-violet-200/70">Preços promocionais válidos exclusivamente até 31/12/2026. A partir de 01/01/2027, voltam a vigorar os preços regulares. Confira as condições no checkout da Cakto.</p>
          <button type="button" onClick={fechar} className="w-full rounded-xl px-4 py-2 text-xs font-semibold text-violet-200/70 transition hover:text-white">Não quero aproveitar agora</button>
        </div>
      </div>
    </div>
  );
}
