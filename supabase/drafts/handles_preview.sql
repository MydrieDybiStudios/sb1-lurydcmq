-- Run preview separately. No personal data returned.
select count(*) missing, array(select 'edu_'||left(replace(gen_random_uuid()::text,'-',''),16) from generate_series(1,3)) examples
from auth.users u left join edu.people p on p.uid=u.id
where u.deleted_at is null and p.handle is null;
