import { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

const RotaAdmin = ({ children }) => {
  const [status, setStatus] = useState('verificando');
  const [detail, setDetail] = useState('');

  useEffect(() => {
    let active = true;

    const verificar = async () => {
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (!active) return;
        if (authError) {
          console.error('[RotaAdmin] Falha ao validar sessão:', authError);
          setDetail('Não foi possível validar sua sessão. Atualize a página e entre novamente.');
          setStatus('erro');
          return;
        }
        if (!user) {
          setDetail('O aplicativo abriu a rota administrativa, mas o Supabase não encontrou uma sessão autenticada neste navegador. Saia da conta, entre novamente e tente outra vez.');
          setStatus('negado');
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', user.id)
          .maybeSingle();

        if (!active) return;

        if (profileError) {
          console.error('[RotaAdmin] Falha ao consultar perfil:', {
            message: profileError.message,
            code: profileError.code,
            userId: user.id,
            email: user.email,
          });
          setDetail(`Sessão identificada para ${user.email || 'usuário sem e-mail'}, mas houve falha ao consultar o perfil (código: ${profileError.code || 'não informado'}). ${profileError.message}`);
          setStatus('erro');
          return;
        }

        if (!profile) {
          console.error('[RotaAdmin] Perfil não encontrado para usuário autenticado:', user.id);
          setDetail(`Sessão identificada para ${user.email || 'usuário sem e-mail'}, mas não existe um perfil associado ao ID ${user.id}.`);
          setStatus('erro');
          return;
        }

        console.info('[RotaAdmin] Permissão consultada:', {
          userId: user.id,
          email: user.email,
          role: profile.role,
        });

        if (profile.role !== 'admin') {
          setDetail(`O Supabase identificou a conta ${user.email || 'sem e-mail'} com perfil "${profile.role || 'sem função'}". O painel exige a função "admin". ID da sessão: ${user.id}.`);
          setStatus('negado');
          return;
        }

        setStatus('admin');
      } catch (error) {
        if (!active) return;
        console.error('[RotaAdmin] Erro inesperado:', error);
        setDetail(error?.message || 'Ocorreu um erro inesperado ao validar o acesso.');
        setStatus('erro');
      }
    };

    verificar();
    return () => { active = false; };
  }, []);

  if (status === 'verificando') return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center">
      <div className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
    </div>
  );

  if (status === 'erro' || status === 'negado') return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/5 p-7 text-center text-white">
        <h1 className="text-xl font-bold">{status === 'negado' ? 'Acesso administrativo não confirmado' : 'Não foi possível validar o acesso'}</h1>
        <p className="mt-3 text-sm leading-6 text-white/70">{detail}</p>
        <p className="mt-4 text-xs leading-5 text-white/40">Esta tela substitui o redirecionamento automático para a dashboard para que a causa real não fique escondida. Nenhuma permissão foi alterada.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-xl bg-violet-700 px-5 py-3 font-bold">Tentar novamente</button>
      </div>
    </div>
  );

  return children;
};

export default RotaAdmin;
