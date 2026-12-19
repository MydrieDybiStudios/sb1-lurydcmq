import { useState, useRef } from 'react';
import People from './People';
import '../pages/connected.css';
export default function InviteMember({ projectId }: { projectId: string }) {
  const [version, reset] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <div className="connected" style={{ minHeight: 0, background: 'transparent' }}>
      <button className="action" onClick={() => ref.current?.showModal()}>
        Пригласить участника
      </button>
      <dialog ref={ref} onClose={() => reset((n) => n + 1)}>
        <h2>Пригласить участника</h2>
        <People key={version} scope={projectId} kind="project" />
        <button className="subtle mt-4" onClick={() => ref.current?.close()}>
          Закрыть
        </button>
      </dialog>
    </div>
  );
}
