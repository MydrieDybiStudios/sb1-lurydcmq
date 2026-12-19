import { supabase } from './supabaseClient';
import { enabled } from './connected';
export const media = enabled && import.meta.env.VITE_EDU_MEDIA === 'true';
const bucket = () => supabase.storage.from('edu-private');
export async function upload(file: File, user: string, kind: 'avatar' | 'cover' | 'room' | 'project', room?: string) {
  const shared = kind === 'room' || kind === 'project';
  const pdf = shared && file.type === 'application/pdf';
  if (!media || file.size > 8 * 1024 * 1024 || !file.size) throw Error('Выберите файл до 8 МБ.');
  const path =
    shared
      ? kind + '/' + room + '/' + user + '_' + crypto.randomUUID() + (pdf ? '.pdf' : '.webp')
      : 'personal/' + user + '/' + kind + '.webp';
  let content: Blob = file;
  if (!pdf) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
      throw Error('Поддерживаются JPEG, PNG и WebP.');
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, (kind === 'avatar' ? 512 : 1920) / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      content = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Error('Ошибка обработки изображения'))),
          'image/webp',
          0.88,
        ),
      );
    } finally {
      bitmap.close();
    }
  }
  const { error } = await bucket().upload(path, content, {
    upsert: !shared,
    contentType: content.type,
  });
  if (error) throw Error('Не удалось загрузить файл.');
  return path;
}
export async function fetchPersonalMedia(user: string, kind: 'avatar' | 'cover') {
  if (!media) return '';
  const folder = 'personal/' + user;
  const file = kind + '.webp';
  const { data, error } = await bucket().list(folder, { search: file, limit: 4 });
  if (error) return '';
  if (!data?.some(item => item.name === file)) {
    if (kind !== 'avatar') return '';
    const { data: profile } = await supabase.from('profiles').select('avatar_url').eq('id', user).maybeSingle();
    const path = profile?.avatar_url;
    return path?.startsWith('avatars/') ? fetchMedia(path) : '';
  }
  return fetchMedia(folder + '/' + file);
}
export async function fetchMedia(path: string) {
  if (!media) throw Error('Хранилище отключено.');
  const imported = /^(avatars|project-files)\/(.+)$/.exec(path);
  if (imported && imported[2].split('/').some(part => !part || part === '.' || part === '..')) return '';
  const { data, error } = imported
    ? await supabase.storage.from(imported[1]).download(imported[2])
    : await bucket().download(path);
  if (!data || error) throw Error('Файл недоступен.');
  return URL.createObjectURL(
    new Blob([data], { type: imported?.[1] === 'project-files' || path.endsWith('.pdf') ? 'application/octet-stream' : 'image/webp' }),
  );
}

