import ArticleDesk from '../components/ArticleDesk';
import articleHero from '../logos/лаборант.jpg';
import SectionIntro from '../components/SectionIntro';
import './public-sections.css';
// src/pages/ArticlesPage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Clock, User, Search, X} from 'lucide-react';
import { Link } from 'react-router-dom';
import './public-pathways.css';
import { articlesData, articleCategories } from '../data/articlesData';

const ArticlesPage: React.FC = () => {

  const [selectedArticle, setSelectedArticle] = useState<typeof articlesData[number] | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const reader = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=reader.current;
    if(selectedArticle && dialog && !dialog.open) dialog.showModal();
    if(!selectedArticle && dialog?.open) dialog.close();
  },[selectedArticle]);

  const filteredArticles = articlesData.filter(article => {
    const matchesCategory = selectedCategory === 'all' || article.category === selectedCategory;
    const matchesSearch = article.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         article.excerpt.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         article.tags.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  return (
    <main className="edu-interior edu-technical min-h-screen bg-gradient-to-b from-gray-900 to-black text-white">
      <div className="public-reading-grid py-6">
        <SectionIntro wide label="Библиотека · Инженерная практика" title="Технические статьи" description="Разборы процессов, оборудования и решений, которые встречаются в нефтегазовой отрасли." photo={articleHero}>
          <a href="#article-search">Найти материал ↓</a><Link to="/glossary">Словарь</Link>
        </SectionIntro>
        {/* Поиск */}
        <div id="article-search" className="relative mb-6">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <input
            type="text"
            aria-label="Найти статью" placeholder="Поиск по статьям…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-gray-800/50 border border-gray-700 rounded-lg px-4 py-3 pl-10 text-white placeholder-gray-400 focus:outline-none focus:border-yellow-500 transition"
          />
          {searchTerm && (
            <button
              type="button" aria-label="Очистить поиск" onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Категории */}
        <div className="flex flex-wrap gap-2 mb-8">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 rounded-lg transition ${
              selectedCategory === 'all'
                ? 'bg-yellow-500 text-black'
                : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
            }`}
          >
            Все
          </button>
          {articleCategories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-4 py-2 rounded-lg transition flex items-center gap-2 ${
                selectedCategory === cat.id
                  ? 'bg-yellow-500 text-black'
                  : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <p className="pathways-hits" aria-live="polite">Материалов в подборке: {filteredArticles.length}</p><section aria-label="Технические статьи" className="edu-article-grid">
          {filteredArticles.map(article => (
            <article key={article.id} className="edu-article-card">
              <div className="edu-article-meta">
                <span><BookOpen size={15} aria-hidden="true"/>{articleCategories.find(c => c.id === article.category)?.name || 'Техническая статья'}</span>
                <span><Clock size={15} aria-hidden="true"/>{article.readTime}</span>
              </div>
              <h2>{article.title}</h2>
              <p>{article.excerpt}</p>
              <footer><span><User size={15} aria-hidden="true"/>{article.author}</span>
                <button type="button" onClick={() => setSelectedArticle(article)} aria-label={'Читать: ' + article.title}>Читать </button>
              </footer>
            </article>
          ))}
        </section>

        {/* Если ничего не найдено */}
        {filteredArticles.length === 0 && (
          <div className="text-center py-12">
            <p className="text-gray-400 text-lg">Статьи не найдены</p>
            <button
              onClick={() => { setSearchTerm(''); setSelectedCategory('all'); }}
              className="mt-4 text-yellow-400 hover:text-yellow-300 underline"
            >
              Сбросить фильтры
            </button>
          </div>
        )}
        <div id="editorial" style={{scrollMarginTop:90}}><ArticleDesk/></div>
      </div>

      {/* Модальное окно со статьёй */}
      <dialog ref={reader} className="pathways-reader" aria-labelledby="pathways-reader-title"
        onClose={()=>setSelectedArticle(null)} onClick={e=>{if(e.target===e.currentTarget)setSelectedArticle(null)}}>
        {selectedArticle&&<div className="pathways-reader-inner">
            <button
              autoFocus type="button" aria-label="Закрыть статью" onClick={() => setSelectedArticle(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-white"
            >
              <X className="w-6 h-6" />
            </button>

            <h2 id="pathways-reader-title" className="text-3xl font-bold text-yellow-400 mb-4">{selectedArticle.title}</h2>
            
            <div className="flex items-center gap-4 text-sm text-gray-400 mb-6 flex-wrap">
              <span className="bg-yellow-500/20 text-yellow-400 px-3 py-1 rounded-full">
                {articleCategories.find(c => c.id === selectedArticle.category)?.name}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-4 h-4" />
                {selectedArticle.readTime}
              </span>
              <span className="flex items-center gap-1">
                <User className="w-4 h-4" />
                {selectedArticle.author}
              </span>
              <span>{selectedArticle.date}</span>
            </div>

            <div 
              className="prose prose-invert max-w-none"
              dangerouslySetInnerHTML={{ __html: selectedArticle.content }}
            />

            {selectedArticle.references && (
              <div className="mt-8 pt-6 border-t border-gray-700">
                <h3 className="text-xl font-bold text-yellow-400 mb-4">Литература</h3>
                <ul className="list-disc pl-5 text-gray-300">
                  {selectedArticle.references.map((ref: string, idx: number) => (
                    <li key={idx}>{ref}</li>
                  ))}
                </ul>
              </div>
            )}
        </div>}
      </dialog>
    </main>
  );
};
export default ArticlesPage;
