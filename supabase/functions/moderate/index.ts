import { createClient } from 'npm:@supabase/supabase-js@2.75.0';
// Require a reviewed server-side admin roster. Never expose these settings in Vite.
Deno.serve(async (req) => {
  const origin = Deno.env.get('EDU_ORIGIN');
  const headers = {
    'Access-Control-Allow-Origin': origin || 'null',
    'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
  };
  const reply = (status: number) => Response.json({ ok: status === 200 }, { status, headers });
  if (!origin || req.headers.get('origin') !== origin) return reply(403);
  if (req.method === 'OPTIONS') return reply(200);
  if (req.method !== 'POST') return reply(405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!,
      auth = req.headers.get('authorization') || '';
    if (!/^Bearer [^ ]+$/i.test(auth)) return reply(401);
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const {
      data: { user },
    } = await caller.auth.getUser(auth.replace(/^Bearer /i, ''));
    const admins = (Deno.env.get('EDU_ADMIN_IDS') || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!user || !admins.includes(user.id) || (await caller.rpc('is_admin')).data !== true) return reply(403);
    const payload = await req.json().catch(() => null);
    if (!payload || typeof payload !== 'object') return reply(400);
    const { target, ban, reason } = payload;
    if (
      typeof target !== 'string' ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(target) ||
      admins.includes(target.toLowerCase()) ||
      typeof ban !== 'boolean' ||
      typeof reason !== 'string' ||
      reason.trim().length < 8 ||
      reason.length > 400
    )
      return reply(400);
    const server = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await server.rpc('edu_moderation_log', {
      actor_id: user.id,
      subject: target,
      reason_text: reason.trim(),
      event_name: ban ? 'ban_requested' : 'unban_requested',
    });
    if (error || data !== true) return reply(403);
    const result = await server.auth.admin.updateUserById(target, { ban_duration: ban ? '24h' : 'none' });
    const audit = await server.rpc('edu_moderation_log', {
      actor_id: user.id,
      subject: target,
      reason_text: reason.trim(),
      event_name: result.error ? 'failed' : ban ? 'banned' : 'unbanned',
    });
    return reply(result.error || audit.error ? 502 : 200);
  } catch {
    return reply(500);
  }
});
