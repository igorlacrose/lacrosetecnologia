import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.3';
import { criarHandler } from './handler.js';

const env = Object.fromEntries(
  ['BANCOS_DONO', 'PLUGGY_CLIENT_ID', 'PLUGGY_CLIENT_SECRET', 'PLUGGY_ITEM_IDS'].map((k) => [k, Deno.env.get(k) ?? '']),
);

// O token é validado pelo Auth; o papel é lido com o próprio token (RLS). Sem service role.
async function autenticar(token: string) {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) return null;
  const aal = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal;
  const { data: p } = await sb.from('profiles').select('role,active').eq('id', data.user.id).maybeSingle();
  return { id: data.user.id, aal, operador: Boolean(p?.active && ['master', 'admin'].includes(p.role)) };
}

Deno.serve(criarHandler({ env, fetch, autenticar }));
