// src/components/YandexPanorama.tsx
import React, { useEffect, useRef } from 'react';

interface YandexPanoramaProps {
  coordinates: [number, number]; // [долгота, широта]
}

declare global {
  interface Window {
    ymaps: {panorama:{
      isSupported(): boolean;
      locate(position:[number,number]):Promise<unknown[]>;
      Player:new(container:HTMLElement, panorama:unknown, options:{direction:[number,number]})=>unknown;
    }};
  }
}

export const YandexPanorama: React.FC<YandexPanoramaProps> = ({ coordinates }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    if (!window.ymaps) {
      const script = document.createElement('script');
      script.src = 'https://api-maps.yandex.ru/2.1/?lang=ru_RU&load=panorama.locate,panorama.Player';
      script.async = true;
      script.onload = initPanorama;
      document.head.appendChild(script);
    } else {
      initPanorama();
    }

    function initPanorama() {
      if (!window.ymaps || !containerRef.current) return;

      if (!window.ymaps.panorama.isSupported()) {
        console.log('Панорамы не поддерживаются в этом браузере');
        return;
      }

      window.ymaps.panorama.locate(coordinates)
        .then((panoramas) => {
          if (!containerRef.current) return;
          if (panoramas.length) {
            new window.ymaps.panorama.Player(containerRef.current, panoramas[0], {
              direction: [0, 0],
            });
          } else {
            containerRef.current.innerHTML = '<p class="text-gray-400">Панорама не найдена для этого места</p>';
          }
        })
        .catch((err: unknown) => {
          console.error('Ошибка загрузки панорамы:', err);
        });
    }

    return () => {
      container.replaceChildren();
    };
  }, [coordinates]);

  return <div ref={containerRef} className="w-full h-[500px] rounded-lg overflow-hidden" />;
};
