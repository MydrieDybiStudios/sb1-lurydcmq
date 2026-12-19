// Paste only a verified iframe src generated for this atlas by Yandex Maps
// (Share → Map widget or Map Constructor → Get map code). No API key is needed.
export const atlasWidgetSource = 'https://yandex.ru/map-widget/v1/?ll=70.400000%2C61.500000&z=7';

export function verifiedYandexWidget(value: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    if (url.host === 'api-maps.yandex.ru' && /^\/frame\/v1\/-\/[\w-]+\/?$/.test(url.pathname)) return url.href;
    if (['yandex.com','yandex.ru'].includes(url.host) && url.pathname === '/map-widget/v1/' &&
        /^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(url.searchParams.get('ll') ?? '') &&
        /^\d{1,2}$/.test(url.searchParams.get('z') ?? '') && [...url.searchParams.keys()].every(key => key === 'll' || key === 'z'))
      return url.href;
    if (url.host === 'yandex.ru' && url.pathname === '/map-widget/v1/' && /^constructor:[\da-f]+$/i.test(url.searchParams.get('um') ?? ''))
      return url.href;
  } catch { /* Missing or malformed embed configuration should leave the atlas available. */ }
  return undefined;
}

export function atlasYandexLink(coordinates?: [number,number]): string {
  const url = new URL('https://yandex.ru/maps/');
  if (coordinates) {
    const [lat,lon] = coordinates;
    url.searchParams.set('ll',lon+','+lat);
    url.searchParams.set('z','12');
    url.searchParams.set('text',lat+','+lon);
  } else {
    url.searchParams.set('ll','70.4,61.5');
    url.searchParams.set('z','7');
  }
  return url.href;
}
