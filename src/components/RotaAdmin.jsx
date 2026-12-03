import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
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
          });
          setDetail('O Verbo não conseguiu consultar sua permissão administrativa. Tente novamente; se persistir, informe o suporte.');
          setStatus('erro');
          return;
        }

        if (!profile) {
          console.error('[RotaAdmin] Perfil não encontrado para usuário autenticado:', user.id);
          setDetail('Sua conta está autenticada, mas o perfil não foi encontrado.');
          setStatus('erro');
          return;
        }

        console.info('[RotaAdmin] Permissão consultada:', { userId: user.id, role: profile.role });
        setStatus(profile.role === 'admin' ? 'admin' : 'negado');
      } catch (error) {
        if (!active) return;
        console.error('[RotaAdmin] Erro inesperado:', error);
        setDetail('Ocorreu um erro inesperado ao validar o acesso.');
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

  if (status === 'erro') return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-7 text-center text-white">
        <h1 className="text-xl font-bold">Não foi possível validar o acesso</h1>
        <p className="mt-3 text-sm leading-6 text-white/65">{detail}</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-6 rounded-xl bg-violet-700 px-5 py-3 font-bold">Tentar novamente</button>
      </div>
    </div>
  );

  if (status === 'negado') return <Navigate to="/" replace />;

  return children;
};

export default RotaAdmin;
