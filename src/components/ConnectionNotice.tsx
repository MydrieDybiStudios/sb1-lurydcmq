import { useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';

export default function ConnectionNotice({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} onCancel={onClose} aria-labelledby="connection-title"
      className="m-auto w-[min(92vw,27rem)] rounded-2xl bg-[#191e24] p-7 text-white backdrop:bg-black/60">
      <button aria-label="Закрыть" onClick={onClose} className="float-right p-1"><X /></button>
      <h2 id="connection-title" className="mb-3 text-xl font-semibold">Аккаунты недоступны</h2>
      <p className="text-gray-300">Вход и регистрация временно недоступны. Публичные разделы можно просматривать без входа.</p>
      {import.meta.env.DEV && <p className="mt-4 break-words text-sm text-amber-300">Проверьте VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY в .env.local и перезапустите Vite.</p>}
      <button className="mt-6 rounded-xl bg-amber-400 px-5 py-3 font-semibold text-black" onClick={onClose}>Вернуться на страницу</button>
    </dialog>
  );
}

