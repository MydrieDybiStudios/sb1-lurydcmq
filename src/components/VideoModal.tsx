// src/components/VideoModal.tsx
import type { FC } from 'react';
import { keepModalFocus, useNativeModal } from '../lib/nativeModal';
import { X } from 'lucide-react';

interface VideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoUrl: string;
  videoTitle: string;
}

const VideoModal: FC<VideoModalProps> = ({ isOpen, onClose, videoUrl, videoTitle }) => {
  const dialog = useNativeModal(isOpen);
  if (!isOpen) return null;
  let player: URL | undefined;
  try {
    const url = new URL(videoUrl);
    if (url.protocol === 'https:') {
      url.searchParams.set('autoplay', '1');
      player = url;
    }
  } catch {
    // The lesson can still be read when its video link is absent or invalid.
  }

  return (
    <dialog ref={dialog} className="edu-native-layer edu-video-layer" aria-label={'Видеолекция: '+videoTitle}
      onCancel={event => {event.preventDefault(); onClose();}}
      onKeyDown={keepModalFocus}
      onClick={event => {if (event.target === event.currentTarget) onClose();}}>
      <div className="relative w-full max-w-5xl mx-4">
        {/* Кнопка закрытия */}
        <button
          onClick={onClose}
          className="absolute -top-12 right-0 text-white hover:text-yellow-400 transition z-10"
          aria-label="Закрыть видео" autoFocus
        >
          <X className="w-8 h-8" />
        </button>

        {/* Контейнер для видео с соотношением сторон 16:9 */}
        <div className="relative pt-[56.25%] bg-black rounded-lg overflow-hidden shadow-2xl border-2 border-yellow-500/30">
          {player ? <iframe
            className="absolute top-0 left-0 w-full h-full"
            src={player.href}
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            title={videoTitle}
          /> : <p className="absolute inset-0 grid place-items-center text-white" role="status">Видео недоступно. Материалы урока можно прочитать в кабинете.</p>}
        </div>

        {/* Название видео */}
        <div className="mt-4 text-center text-white text-lg font-medium">
          {videoTitle}
          {player && <p className="mt-2 text-sm"><a className="underline" href={player.href} target="_blank" rel="noopener noreferrer">Открыть видео у источника</a></p>}
        </div>
      </div>
    </dialog>
  );
};

export default VideoModal;
