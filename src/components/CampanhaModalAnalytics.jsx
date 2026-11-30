import React, { useCallback, useEffect, useState } from 'react';
import { Activity, Eye, MousePointerClick, XCircle, ShoppingCart, DollarSign, RefreshCw, AlertTriangle } from 'lucide-react';
import { supabase } from '../supabaseClient';

const VARIANTE = 'black_das_blacks_2026';
const INICIO_CAMPANHA = '2026-11-17T00:00:00-03:00';
const PAGE_SIZE = 500;

async function buscarTodos(queryFactory) {
  const acumulado = [];
  for (let inicio = 0; ; inicio += PAGE_SIZE) {
    const { data, error } = await queryFactory().range(inicio, inicio + PAGE_SIZE - 1);
    if (error) throw error;
    acumulado.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return acumulado;
}

const numero = (valor) => Number(valor || 0).toLocaleString('pt-BR');
const moeda = (valor) => Number(valor || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const MetricCard = ({ icon: Icon, label, value, detail, color = 'text-violet-300' }) => (
  <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 min-w-0">
    <div className="flex items-center gap-2 text-slate-400 mb-2"><Icon size={15} className={color}/><span className="text-[9px] font-black uppercase tracking-widest">{label}</span></div>
    <p className="text-2xl sm:text-3xl font-black text-white tabular-nums break-words">{value}</p>
    {detail && <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{detail}</p>}
  </div>
);

export default function CampanhaModalAnalytics() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const eventos = await buscarTodos(() => supabase
        .from('eventos_modal_upgrade')
        .select('user_id,acao,criado_em,variante')
        .eq('variante', VARIANTE)
        .gte('criado_em', INICIO_CAMPANHA)
        .order('criado_em', { ascending: true }));

      const compras = await buscarTodos(() => supabase
        .from('cakto_purchases')
        .select('user_id,plan,amount,status,paid_at,popup_variant')
        .gte('paid_at', INICIO_CAMPANHA)
        .order('paid_at', { ascending: true }));

      const usuarios = (acao) => new Set(eventos.filter(e => e.acao === acao && e.user_id).map(e => e.user_id));
      const exibicoes = eventos.filter(e => e.acao === 'exibido');
      const cliques = eventos.filter(e => ['clicou_vitalicio', 'clicou_plus', 'clicou'].includes(e.acao));
      const dispensas = eventos.filter(e => e.acao === 'dispensou');
      const alcance = usuarios('exibido').size;
      const clicadores = new Set(cliques.map(e => e.user_id).filter(Boolean)).size;
      const compradoresComClique = new Set();
      const vendasAtribuidas = compras.filter(c => c.status === 'approved' && c.popup_variant === VARIANTE);
      const vendasApoiadas = compras.filter(c => {
        if (c.status !== 'approved' || !c.user_id || !c.paid_at) return false;
        const pagoEm = new Date(c.paid_at).getTime();
        return cliques.some(e => e.user_id === c.user_id && new Date(e.criado_em).getTime() <= pagoEm && new Date(e.criado_em).getTime() >= pagoEm - 30 * 86400000);
      });
      vendasApoiadas.forEach(v => compradoresComClique.add(v.user_id));

      const receitaAtribuida = vendasAtribuidas.reduce((s, v) => s + Number(v.amount || 0), 0);
      const receitaApoiada = vendasApoiadas.reduce((s, v) => s + Number(v.amount || 0), 0);
      const porDiaMap = new Map();
      exibicoes.forEach(e => {
        const dia = new Date(e.criado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });
        porDiaMap.set(dia, (porDiaMap.get(dia) || 0) + 1);
      });

      setDados({
        impressoes: exibicoes.length,
        alcance,
        frequencia: alcance ? exibicoes.length / alcance : 0,
        cliques: cliques.length,
        clicadores,
        taxaClique: alcance ? (clicadores / alcance) * 100 : 0,
        dispensas: dispensas.length,
        dispensadores: usuarios('dispensou').size,
        taxaDispensa: alcance ? (usuarios('dispensou').size / alcance) * 100 : 0,
        vendasAtribuidas: vendasAtribuidas.length,
        receitaAtribuida,
        vendasApoiadas: vendasApoiadas.length,
        receitaApoiada,
        porDia: [...porDiaMap.entries()],
        eventosTotais: eventos.length,
        comprasSemAtribuicao: compras.filter(c => c.status === 'approved' && !c.popup_variant).length,
      });
      setAtualizadoEm(new Date());
    } catch (e) {
      console.error('Falha ao carregar métricas da campanha:', e);
      setErro(e.message || 'Não foi possível carregar as métricas. Verifique as permissões administrativas.');
      setDados(null);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  return (
    <section className="rounded-[28px] border border-orange-400/20 bg-gradient-to-br from-[#21172b] to-[#151020] p-5 sm:p-7 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[9px] font-black uppercase tracking-[0.2em] text-orange-300">Campanha · Black das Blacks 2026</p>
          <h3 className="mt-1 text-lg font-black text-white">Desempenho do pop-up</h3>
          <p className="mt-1 text-[10px] text-slate-400">Desde 17/11/2026 · dados atualizados diretamente do Supabase</p>
        </div>
        <button onClick={carregar} disabled={carregando} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-[10px] font-bold text-white hover:bg-white/5 disabled:opacity-50">
          <RefreshCw size={13} className={carregando ? 'animate-spin' : ''}/> Atualizar
        </button>
      </div>

      {erro ? (
        <div className="rounded-2xl border border-red-400/20 bg-red-400/5 p-4 text-sm text-red-200 flex gap-2"><AlertTriangle size={17} className="shrink-0"/><span>{erro}</span></div>
      ) : carregando && !dados ? (
        <div className="py-10 text-center text-xs text-slate-400">Carregando e conferindo os registros da campanha...</div>
      ) : dados && (
        <>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <MetricCard icon={Eye} label="Impressões" value={numero(dados.impressoes)} detail={numero(dados.alcance) + ' usuários únicos alcançados'}/>
            <MetricCard icon={Activity} label="Frequência média" value={dados.frequencia.toFixed(2).replace('.', ',') + 'x'} detail="Exibições por usuário alcançado"/>
            <MetricCard icon={MousePointerClick} label="Cliques únicos" value={numero(dados.clicadores)} detail={numero(dados.cliques) + ' eventos de clique · ' + dados.taxaClique.toFixed(1).replace('.', ',') + '% do alcance'} color="text-sky-300"/>
            <MetricCard icon={XCircle} label="Dispensas únicas" value={numero(dados.dispensadores)} detail={numero(dados.dispensas) + ' eventos · ' + dados.taxaDispensa.toFixed(1).replace('.', ',') + '% do alcance'} color="text-amber-300"/>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.05] p-4">
              <div className="flex items-center gap-2 text-emerald-300 mb-2"><ShoppingCart size={15}/><span className="text-[9px] font-black uppercase tracking-widest">Vendas atribuídas à campanha</span></div>
              <p className="text-2xl font-black text-white">{numero(dados.vendasAtribuidas)} · {moeda(dados.receitaAtribuida)}</p>
              <p className="mt-1 text-[10px] text-slate-400">Somente compras com popup_variant identificado como Black das Blacks.</p>
            </div>
            <div className="rounded-2xl border border-sky-400/20 bg-sky-400/[0.05] p-4">
              <div className="flex items-center gap-2 text-sky-300 mb-2"><DollarSign size={15}/><span className="text-[9px] font-black uppercase tracking-widest">Compras após clique (janela de 30 dias)</span></div>
              <p className="text-2xl font-black text-white">{numero(dados.vendasApoiadas)} · {moeda(dados.receitaApoiada)}</p>
              <p className="mt-1 text-[10px] text-slate-400">Associação pelo mesmo usuário e clique anterior; indicador assistido, não atribuição causal.</p>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-white mb-3">Exibições por dia</h4>
            {dados.porDia.length ? <div className="flex flex-wrap gap-2">{dados.porDia.map(([dia, total]) => <div key={dia} className="rounded-xl bg-white/5 px-3 py-2"><p className="text-[9px] text-slate-400">{dia}</p><p className="text-sm font-black text-white">{numero(total)}</p></div>)}</div> : <p className="text-xs text-slate-500">Nenhuma exibição registrada.</p>}
          </div>

          <p className="text-[10px] leading-relaxed text-slate-500">
            Auditoria: {numero(dados.eventosTotais)} eventos lidos. {numero(dados.comprasSemAtribuicao)} compras aprovadas desde o início da campanha ainda estão sem identificação de variante; elas não entram nas vendas atribuídas. Última atualização: {atualizadoEm?.toLocaleString('pt-BR')}.
          </p>
        </>
      )}
    </section>
  );
}
