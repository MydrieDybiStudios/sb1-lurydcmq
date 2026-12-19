begin;
-- A unique constraint collision aborts the entire batch. First personal change remains available.
insert into edu.people(uid,handle)
select u.id,'edu_'||left(replace(gen_random_uuid()::text,'-',''),16)
from auth.users u left join edu.people p on p.uid=u.id
where u.deleted_at is null and p.handle is null
on conflict(uid) do update set handle=excluded.handle where edu.people.handle is null;
commit;
