-- Target opt-in: persist the existing bundled direction classifications for legacy courses.
-- Do not overwrite a title, lesson, assessment or manually configured direction.
WITH chosen(id,title,tags) AS (VALUES
 (1,'Введение в нефтегазовую отрасль',ARRAY['oil-gas','geology','chemistry','energy','it','ecology']),
 (2,'История добычи нефти и газа',ARRAY['oil-gas','geology','chemistry','energy','it','ecology']),
 (3,'Геология нефти и газа',ARRAY['geology','oil-gas']),
 (4,'Методы добычи нефти',ARRAY['oil-gas']),
 (5,'Транспортировка и хранение нефти',ARRAY['oil-gas','energy']),
 (6,'Экология и устойчивое развитие',ARRAY['oil-gas','geology','chemistry','energy','ecology']),
 (7,'Химия нефти и газа',ARRAY['chemistry','oil-gas','geology']),
 (8,'Автоматизация и цифровизация в нефтегазовой отрасли',ARRAY['it','oil-gas','energy']),
 (9,'Информационные системы и анализ данных в нефтегазовой отрасли',ARRAY['it','oil-gas','geology']),
 (10,'Цифровые двойники и симуляторы в нефтегазовой отрасли',ARRAY['it','oil-gas']),
 (11,'Кибербезопасность в нефтегазовом секторе',ARRAY['it','oil-gas','energy']),
 (12,'Охрана окружающей среды при добыче нефти и газа',ARRAY['ecology','oil-gas']),
 (13,'Технологии снижения выбросов и углеродный след',ARRAY['ecology','energy','chemistry']),
 (14,'Экологический мониторинг и аудит',ARRAY['ecology','it','oil-gas'])
)
UPDATE public.courses c SET directions=chosen.tags FROM chosen
WHERE c.id=chosen.id AND c.title=chosen.title AND coalesce(cardinality(c.directions),0)=0;
