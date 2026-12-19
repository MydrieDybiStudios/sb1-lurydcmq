import { supabase } from './supabaseClient';
export const enabled = import.meta.env.VITE_CONNECTED === 'true';
export const unavailable = 'Для этой функции требуется подключение серверного модуля.';
export const normalize = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const valid = (s: string) =>
  /^[a-z0-9_]{3,24}$/.test(s) &&
  ![
    'admin',
    'administrator',
    'support',
    'system',
    'root',
    'moderator',
    'ugra',
    'mentor',
    'teacher',
    'official',
    'security',
    'help',
  ].includes(s);
export const defaults = {
  verified: '',
  handle: '',
  bio: '',
  interests: '',
  discover: false,
  share_profile: false,
  messages: false,
  invites: false,
  alerts: true,
};
export async function call<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!enabled) throw Error(unavailable);
  const { data, error } = await supabase.rpc('edu_api', { op, args }).abortSignal(AbortSignal.timeout(15000));
  if (error) {
    if (error.code === 'PGRST202') throw Error('Серверный модуль ещё не установлен. Повтор запроса не поможет.');
    if (error.code === '42501' || error.code === 'PGRST301') throw Error('Доступ не подтверждён. Проверьте вход и права.');
    if (error.code === '57014' || /AbortError|TimeoutError|Failed to fetch/i.test(error.message))
      throw Error('Сервер не ответил. Проверьте соединение и обновите раздел.');
    throw Error('Сервер не выполнил запрос. Обновите раздел и попробуйте снова.');
  }
  if (data?.failure) throw Error(data.failure);
  return data as T;
}
