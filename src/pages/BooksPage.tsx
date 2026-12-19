import libraryArchive from '../logos/история2.jpg';
import SectionIntro from '../components/SectionIntro';
import './public-sections.css';
import { useState } from 'react';
import './public-editorial.css';
import { Search, X, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { booksData, bookCategories } from '../data/booksData';

const normalize = (text:string)=>text.toLowerCase().replace(/ё/g,'е').trim();
const categories = bookCategories.filter(cat=>cat.id==='all'||booksData.some(book=>book.category===cat.id));

export default function BooksPage() {
  const [category,setCategory] = useState('all');
  const [query,setQuery] = useState('');
  const terms = normalize(query).split(/\s+/);
  const books = booksData.filter(book=>{
    const text = normalize([book.title,book.author,book.description,book.source,...book.tags].join(' '));
    return (category==='all'||book.category===category) && terms.every(term=>text.includes(term));
  });

  return <main className="academy edu-library min-h-screen text-white">
    <div className="public-reading-grid py-6">
      <SectionIntro wide label="Библиотека · Учебные материалы" title="Книги и методички" description="Найдите учебник, справочник или методическое издание и перейдите к первоисточнику." photo={libraryArchive}>
        <a href="#library-query">Поиск изданий ↓</a><Link to="/articles">Технические статьи</Link>
      </SectionIntro>
      <div className="public-catalog-tools">
        <div id="library-query" className="public-catalog-search bg-white text-gray-900 px-4 py-3 flex gap-3 items-center rounded-xl">
          <Search size={20} aria-hidden="true"/>
          <input type="search" aria-label="Поиск в библиотеке" placeholder="Название, автор или тема" className="flex-1 min-w-0" value={query} onChange={e=>setQuery(e.target.value)}/>
          {query && <button type="button" aria-label="Очистить поиск" onClick={()=>setQuery('')}><X size={19}/></button>}
        </div>
        <Link to="/glossary">Словарь отрасли</Link>
      </div>
      <div className="flex gap-2 flex-wrap mb-5">
        {categories.map(cat=><button key={cat.id} onClick={()=>setCategory(cat.id)} aria-pressed={category===cat.id}
          className="py-2 px-4 rounded-lg bg-[#272d33] aria-pressed:bg-amber-400 aria-pressed:text-black font-semibold text-sm">{cat.name}</button>)}
      </div>
      <p className="text-gray-300 mb-6 text-sm">Полный текст доступен на сайтах источников. Для некоторых изданий нужна регистрация или подписка.</p>
      <p className="library-results" aria-live="polite">Изданий в подборке: {books.length}</p><div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
        {books.map(book=><article key={book.id} className="bg-[#1c2228] border border-white/10 rounded-2xl overflow-hidden">
          <div className="flex gap-5 p-5">
            <div aria-hidden="true" className="rounded-r-lg w-[27%] shrink-0 bg-cover shadow-lg flex items-end p-2 border-l-4 border-amber-300/70 aspect-[3/4] self-start"
              style={{backgroundImage:'linear-gradient(0deg,#0a0f16,transparent 80%),url(/images/'+(book.category==='manual'?'pump':book.category==='textbook'?'rig-960':'dawn')+'.webp)',backgroundPosition:'70% center'}}>
              <span className="text-xs font-bold tracking-widest">{book.year}</span>
            </div>
            <div className="min-w-0">
              <p className="text-amber-400 text-xs mb-2 font-semibold">{book.pages} стр. · {book.format.toUpperCase()}</p>
              <h2 className="font-bold text-lg leading-tight mb-3">{book.title}</h2>
              <p className="text-sm text-gray-300">{book.author}</p>
            </div>
          </div>
          <details className="px-5 pb-5 text-sm text-gray-300">
            <summary className="cursor-pointer font-semibold">Об издании</summary>
            <p className="leading-relaxed my-3">{book.description}</p>
            <p>{book.source}</p>
            <div className="flex gap-3 flex-wrap mt-3">{book.tags.map(tag=><button key={tag} onClick={()=>{setCategory('all');setQuery(tag);window.scrollTo(0,0)}} className="text-amber-400">#{tag}</button>)}</div>
          </details>
          <div className="flex flex-wrap justify-between items-center gap-3 px-5 py-4 border-t border-white/10 text-sm">
            <a href={book.catalogueUrl ?? book.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-amber-400 font-bold hover:underline">Открыть источник <ExternalLink size={16}/></a>
            {book.catalogueUrl && <a target="_blank" rel="noopener noreferrer" href={book.sourceUrl}>Twirpx</a>}
          </div>
        </article>)}
      </div>
      {!books.length && <div role="status" className="text-center py-12">
        <p>Книги не найдены</p>
        <button className="text-amber-400 underline mt-3" onClick={()=>{setCategory('all');setQuery('')}}>Сбросить фильтры</button>
      </div>}
    </div>
  </main>;
}


