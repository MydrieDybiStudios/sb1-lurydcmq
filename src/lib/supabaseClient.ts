import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

function validEndpoint(value: string) {
  try {
    const endpoint = new URL(value);
    return endpoint.protocol === 'https:' ||
      (endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname));
  } catch {
    return false;
  }
}

export const isConfigured = Boolean(url && key && validEndpoint(url));

// The SDK requires a URL even for public pages. Never send requests without configuration.
export const supabase = createClient(
  isConfigured ? url : 'https://offline.invalid',
  isConfigured ? key : 'offline',
  {
    auth: {
      persistSession: isConfigured,
      autoRefreshToken: isConfigured,
      detectSessionInUrl: isConfigured,
    },
    global: {
      fetch: async (input, options) => {
        if (!isConfigured) throw new Error('Подключение к сервису не настроено.');
        return fetch(input, options);
      },
    },
  },
);
