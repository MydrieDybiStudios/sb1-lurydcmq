import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { List, Columns3, Plus, Edit, Trash2, CheckCircle, Circle, CircleDot, UserRoundCheck } from 'lucide-react';

import { TeamContributionBadge } from './ProjectContributions';

interface Task {
  id: string;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done';
  assigned_to: string | null;
  edu_assigned_by?: string | null;
  due_date: string | null;
  created_at: string;
}

interface TaskListProps {
  projectId: string;
  isOwner: boolean;
  userId: string;
  assignmentEnabled: boolean;
  members: Array<{id:string;name:string;assignable:boolean;label:string|null}>;
  onCounts: (counts:{total:number;done:number}|null)=>void;
}

const TaskList: React.FC<TaskListProps> = ({ projectId, isOwner, onCounts, assignmentEnabled, members }) => {
  const [board,setBoard] = useState(true);
  const [failed,setFailed] = useState(false);
  const [writeError, setWriteError] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusPending,setStatusPending]=useState<string|null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const taskId = new URLSearchParams(window.location.search).get('task');
  useEffect(()=>{
    if(taskId) document.getElementById('task-'+taskId)?.scrollIntoView({block:'center'});
  },[taskId,tasks]);
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    due_date: '',
    status: 'todo',
    assigned_to: ''
  });
  const [loading, setLoading] = useState(true);

  const fetchTasks = React.useCallback(async () => {
    const { data, error } = await supabase
      .from('project_tasks')
      .select('*')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    setFailed(!!error);
    onCounts(error ? null : {total:data.length,done:data.filter(task=>task.status==="done").length});
    if (!error) setTasks(data);
    setLoading(false);
  }, [projectId, onCounts]);

  useEffect(() => { void fetchTasks(); }, [fetchTasks]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !formData.title.trim()) return;
    setSaving(true);
    setWriteError('');

    const payload = {
      project_id: projectId,
      title: formData.title,
      description: formData.description,
      due_date: formData.due_date || null,
      status: formData.status,
      ...(assignmentEnabled?{assigned_to:formData.assigned_to||null}:{}),
    };

    try {
      const mutation = editingTask
        ? supabase.from('project_tasks').update(payload).eq('project_id', projectId).eq('id', editingTask.id)
        : supabase.from('project_tasks').insert(payload);
      const {error} = await mutation.select('id').single();
      if (error) throw error;
      resetForm();
      await fetchTasks();
    } catch {
      setWriteError('Сохранение не подтверждено. Проверьте список задач перед повтором.');
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setShowForm(false);
    setEditingTask(null);
    setFormData({ title: '', description: '', due_date: '', status: 'todo', assigned_to: '' });
  };

  const updateStatus = async (task: Task, newStatus: Task['status']) => {
    if(statusPending)return;
    setStatusPending(task.id);setWriteError('');
    try {
      const {error} = await supabase.from('project_tasks')
        .update({status:newStatus,completed_at:newStatus==='done'?new Date().toISOString():null})
        .eq('project_id',projectId).eq('id',task.id).eq('status',task.status).select('id').single();
      await fetchTasks();
      if(error)setWriteError('Статус не изменился. Проверьте обновлённую доску и попробуйте снова.');
    } finally {
      setStatusPending(null);
    }
  };

  const deleteTask = async (id: string) => {
    if (confirm('Удалить задачу?')) {
      const {error}=await supabase.from('project_tasks').delete().eq('project_id',projectId).eq('id',id).select('id').single();
      if(error){setWriteError('Не удалось удалить задачу.');return;}
      void fetchTasks();
    }
  };

  const editTask = (task: Task) => {
    setEditingTask(task);
    setFormData({
      title: task.title,
      description: task.description || '',
      due_date: task.due_date?.slice(0, 10) || '',
      status: task.status,
      assigned_to: task.assigned_to || '',
    });
    setShowForm(true);
  };

  const getStatusIcon = (status: string) => {
    if (status === 'done') return <CheckCircle className="w-5 h-5 text-green-500" />;
    if (status === 'in_progress') return <CircleDot className="w-5 h-5 text-yellow-500" />;
    return <Circle className="w-5 h-5 text-gray-400" />;
  };

  if (failed) return <p role="alert">Не удалось загрузить задачи. <button onClick={fetchTasks}>Повторить</button></p>;
  if (loading) return <div className="text-center py-4">Загрузка задач...</div>;

  return (
    <>
    {writeError && <p role="alert">{writeError}</p>}
    <div>
      <div className="flex flex-wrap gap-3 justify-between items-center mb-4">
        <h2 className="text-xl font-bold">Задачи проекта</h2>
        <button className="switch-board" onClick={()=>setBoard(!board)}>{board?<List size={17}/>:<Columns3 size={17}/>}{board?"Список":"Канбан"}</button>
        {isOwner && (
          <button
            onClick={() => { setShowForm(true); setEditingTask(null); setFormData({ title: '', description: '', due_date: '', status: 'todo', assigned_to: '' }); }}
            className="bg-yellow-500 hover:bg-yellow-600 text-black px-3 py-1 rounded-lg flex items-center gap-1 text-sm"
          >
            <Plus className="w-4 h-4" />
            Добавить
          </button>
        )}
      </div>

      {showForm && (
        <div className="bg-white rounded-xl shadow p-4 mb-6 border border-gray-200">
          <h3 className="font-bold mb-3">{editingTask ? 'Редактировать задачу' : 'Новая задача'}</h3>
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              name="title"
              placeholder="Название *"
              value={formData.title}
              onChange={handleInputChange}
              className="w-full border rounded-lg px-3 py-2"
              required
            />
            <textarea
              name="description"
              placeholder="Описание"
              value={formData.description}
              onChange={handleInputChange}
              rows={2}
              className="w-full border rounded-lg px-3 py-2"
            />
            <input
              name="due_date"
              type="date"
              value={formData.due_date}
              onChange={handleInputChange}
              className="border rounded-lg px-3 py-2"
            />
            <select
              name="status"
              value={formData.status}
              onChange={handleInputChange}
              className="border rounded-lg px-3 py-2"
            >
              <option value="todo">К выполнению</option>
              <option value="in_progress">В работе</option>
              <option value="done">Выполнено</option>
            </select>
            {assignmentEnabled&&<label className="task-assignee-field">Исполнитель
              <select name="assigned_to" value={formData.assigned_to} onChange={handleInputChange} disabled={saving}
                className="border rounded-lg px-3 py-2">
                <option value="">Без исполнителя</option>
                {formData.assigned_to&&!members.some(m=>m.id===formData.assigned_to&&m.assignable)&&
                  <option value={formData.assigned_to} disabled>Текущий исполнитель недоступен</option>}
                {members.filter(m=>m.assignable).map(m=><option key={m.id} value={m.id}>
                  {m.name}{m.label?' · '+m.label:''}
                </option>)}
              </select>
            </label>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={resetForm} className="px-4 py-2 border rounded-lg">Отмена</button>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-yellow-500 rounded-lg">Сохранить</button>
            </div>
          </form>
        </div>
      )}

      <div className={board?'columns-board':'task-rows'}>
        {(board ? ['todo','in_progress','done'] : ['all']).map(status=>{
          const rows = status==='all'?tasks:tasks.filter(task=>task.status===status);
          return <div key={status}>
            {board && <h3>{status==='todo'?'К выполнению':status==='in_progress'?'В работе':'Готово'} · {rows.length}</h3>}
            {rows.map(task => {
              const assignee=members.find(m=>m.id===task.assigned_to);
              const assigner=members.find(m=>m.id===task.edu_assigned_by);
              return (
          <div key={task.id} id={"task-"+task.id} className={"bg-white rounded-xl shadow-sm p-4 border "+(taskId===task.id?"border-amber-500 ring-2 ring-amber-200":"border-gray-200")}>
            <div className="task-content flex items-start justify-between">
              <div className="flex items-start gap-3">
                {task.status==='done'?<span className="mt-1" aria-label="Задача готова" title="Готово">{getStatusIcon(task.status)}</span>:
                <button type="button" aria-label={task.status==='todo'?'Взять в работу':'Отметить готовой'} title={task.status==='todo'?'Взять в работу':'Отметить готовой'}
                  disabled={Boolean(statusPending)} onClick={()=>void updateStatus(task,task.status==='todo'?'in_progress':'done')} className="mt-1">
                  {getStatusIcon(task.status)}
                </button>}
                <div>
                  <h4 className="font-semibold">{task.title}</h4>
                  {task.description && <p className="text-sm text-gray-600 mt-1">{task.description}</p>}
                  <div className="task-assignment-info">
                    <UserRoundCheck size={14} aria-hidden="true"/>
                    <strong>{task.assigned_to ? 'Исполнитель: '+(assignee?.name || 'недоступен') : 'Без исполнителя'}</strong>
                    {assignee?.label&&<TeamContributionBadge label={assignee.label}/>}
                  </div>
                  {task.assigned_to&&assigner&&<small>Назначил: {assigner.name}</small>}
                  {task.due_date && (
                    <p className="text-xs text-gray-400 mt-1">Срок: {new Date(task.due_date).toLocaleDateString('ru-RU')}</p>
                  )}
                </div>
              </div>
              {isOwner && (
                <div className="task-tools flex gap-2">
                  <button aria-label="Изменить задачу" onClick={() => editTask(task)} className="text-blue-500 hover:text-blue-700"><Edit className="w-4 h-4" /></button>
                  <button aria-label="Удалить задачу" onClick={() => deleteTask(task.id)} className="text-red-500 hover:text-red-700"><Trash2 className="w-4 h-4" /></button>
                </div>
              )}
            </div>
          </div>
        )})}
            {!rows.length && <p className="py-8 text-center text-gray-400">Нет задач</p>}
          </div>
        })}
      </div>
    </div>
    </>
  );
};

export default TaskList;


