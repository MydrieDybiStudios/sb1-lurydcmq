import {useEffect,useRef,useState} from 'react';
import {directions} from '../data/directionsData';


export default function DirectionSelector({isOpen,onClose,onSelect,currentDirection}:{
  isOpen:boolean;
  onClose:()=>void;
  onSelect:(directionId:string)=>Promise<void>;
  currentDirection?:string;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected, choose]=useState(currentDirection || '');
  const [busy, wait]=useState(false);
  const [error, fail]=useState('');
  useEffect(()=>{
    if(isOpen){
      choose(previous => previous || currentDirection || '');
      fail('');
      if(!dialog.current?.open) dialog.current?.showModal();
    }else dialog.current?.close();
  },[isOpen,currentDirection]);
  async function apply(e:React.FormEvent){
    e.preventDefault();
    if(!selected||busy)return;
    wait(true);
    fail('');
    try{await onSelect(selected);onClose()}
    catch{fail('Не удалось сохранить направление. Повторите попытку.')}
    finally{wait(false)}
  }
  return <dialog ref={dialog} aria-labelledby="direction-title" onCancel={event=>{event.preventDefault();if(!busy)onClose()}} className="m-auto max-w-none w-[min(100%,44rem)] max-h-[95dvh] rounded-2xl p-5 backdrop:bg-black/60">
    <form onSubmit={apply}>
      <h2 id="direction-title" className="text-2xl font-bold mb-4">Сменить направление</h2>
      <fieldset disabled={busy} className="grid sm:grid-cols-2 gap-3">
        {directions.map(dir=>{
                  return <label key={dir.id} className={'block cursor-pointer rounded-xl border p-4 transition-shadow hover:shadow-md focus-within:ring-2 focus-within:ring-amber-600 focus-within:ring-offset-2 '+(dir.id===currentDirection?'border-amber-500 bg-amber-50':selected===dir.id?'border-slate-800 bg-slate-900 text-white':'border-slate-300')}>
            <input type="radio" name="direction" checked={selected===dir.id} onChange={()=>choose(dir.id)} className="mr-2 accent-amber-600"/>
            <b>{dir.name}</b>
            <span className="block text-sm my-2">{dir.description}</span>
            <span className="text-sm font-bold">{dir.id===currentDirection?'Текущее':selected===dir.id?'Выбрано · ещё не применено':''}</span>
          </label>
        })}
      </fieldset>
      <p role="alert" className="my-3 text-red-700">{error}</p>
      <div className="flex gap-3 justify-end">
        <button type="button" onClick={onClose} disabled={busy}>Отмена</button>
        <button disabled={!selected||selected===currentDirection||busy} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold disabled:opacity-50">{busy?'Сохраняем…':'Применить'}</button>
      </div>
    </form>
  </dialog>;
}

