import bundled from '../data/coursesData';
import {approvedVideo,assessedTest,completeLessons,completeTest} from '../lib/programs';
// src/pages/AdminCoursesPage.tsx
import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

import { Plus, Edit, Trash2 } from 'lucide-react';

interface Course {
  id: number;
  title: string;
  description: string;
  video_url?: string;
  directions: string[];
  lessons: unknown;
  test: unknown;
  icon?: string;
}

const AdminCoursesPage: React.FC = () => {
  
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    directions: '',
    lessons: '',
    test: '',
    video_url: '',
    icon: ''
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCourses();
  }, []);

  const fetchCourses = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('courses')
      .select('*')
      .order('id', { ascending: true }).abortSignal(AbortSignal.timeout(15000));
    if (error) {
      setError('Не удалось загрузить курсы. Обновите страницу.');
    } else {
      setCourses(data || []);
    }
    setLoading(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const validateJSON = (str: string): boolean => {
    if (!str.trim()) return true;
    try {
      JSON.parse(str);
      return true;
    } catch {
      return false;
    }
  };

  const [saving,setSaving]=useState(false);
  const handleSave = async () => {
    if(saving) return;
    setError(null);

    if (!formData.title.trim()) {
      setError('Название обязательно');
      return;
    }

    if (!validateJSON(formData.lessons)) {
      setError('Поле "Уроки" должно быть валидным JSON');
      return;
    }

    if (formData.test.trim() && !validateJSON(formData.test)) {
      setError('Поле "Тест" должно быть валидным JSON');
      return;
    }

    const lessons=JSON.parse(formData.lessons);
    const test=formData.test.trim()?JSON.parse(formData.test):null;
    const protectedTest=assessedTest(editingCourse?.test);
    if(assessedTest(test)!==protectedTest){
      setError('Проверочный тест меняется только на сервере.');return;
    }
    const packaged=editingCourse && bundled.some(c=>c.id===editingCourse.id);
    if(!completeLessons(lessons) && !(packaged && JSON.stringify(lessons)===JSON.stringify(editingCourse.lessons??[]))){
      setError('Для каждого урока укажите название title и текст content.');return;
    }
    if(!protectedTest && !completeTest(test) && !(packaged && JSON.stringify(test)===JSON.stringify(editingCourse.test??null))){
      setError('Добавьте вопросы теста, варианты ответа и номер правильного ответа от нуля.');return;
    }
    if(formData.video_url.trim() && formData.video_url.trim()!==editingCourse?.video_url && !approvedVideo(formData.video_url.trim())){
      setError('Укажите HTTPS-ссылку для встраивания с Rutube, VK или YouTube.');return;
    }
    const payload = {
      title: formData.title.trim(),
      description: formData.description.trim() || null,
      directions: formData.directions
        .split(',')
        .map(s => s.trim())
        .filter(Boolean),
      lessons: packaged && editingCourse.lessons==null && !lessons.length ? null : lessons,
      test,
      video_url: formData.video_url.trim() || null,
      icon: formData.icon.trim() || null,
    };

    try {
      setSaving(true);
      let result;
      if (editingCourse) {
        result = await supabase
          .from('courses')
          .update(payload)
          .eq('id', editingCourse.id).select('id').single();
      } else {
        result = await supabase
          .from('courses')
          .insert([payload]).select('id').single();
      }

      const { error } = result;
      if (error) {
        setError('Сохранение курса не подтверждено. Проверьте доступ и список курсов.');
      } else {

        fetchCourses();
        cancelForm();
      }
    } catch (err) {
      console.error('Исключение:', err);
      setError(err instanceof Error ? err.message : 'Не удалось сохранить курс.');
    } finally {setSaving(false);}
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Вы уверены, что хотите удалить этот курс?')) return;
    const { error } = await supabase.from('courses').delete().eq('id', id);
    if (error) {
      alert('Ошибка удаления: ' + error.message);
    } else {
      fetchCourses();
    }
  };

  const handleEdit = (course: Course) => {
    setEditingCourse(course);
    setFormData({
      title: course.title,
      description: course.description || '',
      directions: (course.directions ?? []).join(', '),
      lessons: JSON.stringify(course.lessons ?? [], null, 2),
      test: JSON.stringify(course.test, null, 2),
      video_url: course.video_url || '',
      icon: course.icon || '',
    });
    setShowForm(true);
  };

  const handleAddNew = () => {
    setEditingCourse(null);
    setFormData({
      title: '',
      description: '',
      directions: '',
      lessons: '',
      test: '',
      video_url: '',
      icon: ''
    });
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingCourse(null);
    setFormData({
      title: '',
      description: '',
      directions: '',
      lessons: '',
      test: '',
      video_url: '',
      icon: ''
    });
    setError(null);
  };

  return (
    <div>
      <div className="sheet admin-panel"><div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold text-gray-800">Управление курсами</h1>
          <button
            onClick={handleAddNew}
            className="bg-yellow-500 hover:bg-yellow-600 text-black px-4 py-2 rounded-lg flex items-center gap-2"
          >
            <Plus className="w-5 h-5" />
            Добавить курс
          </button>
        </div>

        {error && (
          <div role="alert" className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
            {error}
          </div>
        )}

        {showForm && (
          <div className="bg-white rounded-xl shadow-lg p-6 mb-8 border border-gray-200">
            <h2 className="text-xl font-bold mb-4">
              {editingCourse ? 'Редактировать курс' : 'Новый курс'}
            </h2>
            <div className="grid gap-4">
              <div><label htmlFor="course-field-title" className="block text-sm font-medium text-gray-700 mb-1">Название *</label><input id="course-field-title"
                name="title"
                value={formData.title}
                onChange={handleInputChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              /></div>

              <div><label htmlFor="course-field-description" className="block text-sm font-medium text-gray-700 mb-1">Описание</label><textarea id="course-field-description"
                name="description"
                value={formData.description}
                onChange={handleInputChange}
                rows={3}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              /></div>

              <div><label htmlFor="course-field-directions" className="block text-sm font-medium text-gray-700 mb-1">Направления (через запятую)</label><input id="course-field-directions"
                name="directions"
                value={formData.directions}
                onChange={handleInputChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              /></div>

              <div>
                <label htmlFor="course-field-1" className="block text-sm font-medium text-gray-700 mb-1">
                  Уроки (JSON-массив) *
                </label>
                <textarea id="course-field-1"
                  name="lessons"
                  value={formData.lessons}
                  onChange={handleInputChange}
                  rows={6}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-sm"
                  placeholder='[{"title":"Урок 1","content":"..."}, ...]'
                />
              </div>
              <div>
                <label htmlFor="course-field-2" className="block text-sm font-medium text-gray-700 mb-1">
                  {assessedTest(editingCourse?.test) ? 'Итоговый тест · ключ хранится на сервере' : 'Тренировочный тест (JSON)'}
                </label>
                <textarea id="course-field-2"
                  name="test"
                  readOnly={assessedTest(editingCourse?.test)}
                  value={formData.test}
                  onChange={handleInputChange}
                  rows={5}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-sm"
                  placeholder='{"title":"Тест","questions":[...]}'
                />
              </div>
              <div><label htmlFor="course-field-video_url" className="block text-sm font-medium text-gray-700 mb-1">URL видео</label><input id="course-field-video_url"
                name="video_url"
                value={formData.video_url}
                onChange={handleInputChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              /></div>

              <div><label htmlFor="course-field-icon" className="block text-sm font-medium text-gray-700 mb-1">Иконка (эмодзи)</label><input id="course-field-icon"
                name="icon"
                value={formData.icon}
                onChange={handleInputChange}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              /></div>

              <div className="flex justify-end gap-3">
                <button
                  onClick={cancelForm}
                  className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Отмена
                </button>
                <button
                  disabled={saving} onClick={handleSave}
                  className="px-4 py-2 bg-yellow-500 hover:bg-yellow-600 text-black rounded-lg font-medium"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-gray-500">Загрузка...</div>
          ) : courses.length === 0 ? (
            <div className="p-8 text-center text-gray-500">
              Курсов пока нет. Нажмите "Добавить курс", чтобы создать первый.
            </div>
          ) : (
            <table className="w-full">
              <thead className="bg-gray-100">
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">ID</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Название</th>
                  <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Направления</th>
                  <th className="px-4 py-3 text-right text-sm font-semibold text-gray-700">Действия</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {courses.map((course) => (
                  <tr key={course.id} className="hover:bg-gray-50">
                    <td data-name="ID" className="px-4 py-3 text-sm">{course.id}</td>
                    <td data-name="Название" className="px-4 py-3 text-sm font-medium">{course.title}</td>
                    <td data-name="Направления" className="px-4 py-3 text-sm text-gray-600">
                      {Array.isArray(course.directions) ? (course.directions ?? []).join(', ') : ''}
                    </td>
                    <td data-name="Действия" className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleEdit(course)}
                        className="text-blue-600 hover:text-blue-800 mr-3"
                        aria-label="Редактировать" title="Редактировать"
                      >
                        <Edit className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => handleDelete(course.id)}
                        className="text-red-600 hover:text-red-800"
                        aria-label="Удалить" title="Удалить"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminCoursesPage;
