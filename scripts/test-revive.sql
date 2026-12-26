-- 잃어버린 일 되살리기 점검: 빈 DB에 마이그레이션을 마친 뒤 psql -f scripts/test-revive.sql
\set ON_ERROR_STOP 1
insert into tenants(id,name,kind) values('00000000-0000-0000-0000-000000000001','t',(select coalesce((regexp_match(pg_get_constraintdef(oid),'''([a-z]+)'''))[1],'company') from pg_constraint where conrelid='tenants'::regclass and pg_get_constraintdef(oid) like '%kind%' limit 1));
insert into projects(id,tenant_id,name) values('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','p');
insert into manager_bots(id,tenant_id,name,title,model_tier,soul_md) values('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-000000000001','n','t','coding','');
create temp table c(n int,title text,st text,dep int,mins int,resume int,jobst text,att int,lock int);
insert into c values
 (1,'lost queued','queued',null,20,null,null,0,0),(2,'fresh','queued',null,2,null,null,0,0),(3,'has job','queued',null,20,null,'queued',0,0),
 (4,'waits dep','queued',2,20,null,null,0,0),(5,'resting','queued',null,20,-60,null,0,0),(6,'dead 3 tries','in_progress',null,20,null,'running',3,20),
 (7,'long running','in_progress',null,20,null,'running',3,1),(8,'done','done',null,20,null,null,0,0),(9,'review lost','in_review',null,20,null,'done',1,0),(10,'dep done','queued',8,20,null,null,0,0);
insert into tasks(id,tenant_id,project_id,owner_bot_id,title,status,depends_on) select ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,'00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b1',title,'queued',('00000000-0000-0000-0000-'||lpad(dep::text,12,'0'))::uuid from c;
set session_replication_role=replica;
update tasks t set status=c.st,updated_at=now()-make_interval(mins=>c.mins),resume_at=now()-make_interval(mins=>c.resume) from c where t.title=c.title;
insert into jobs(tenant_id,type,payload,status,attempts,locked_at) select '00000000-0000-0000-0000-000000000001','worker.run',jsonb_build_object('taskId',('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))),jobst,att,now()-make_interval(mins=>lock) from c where jobst is not null;
set session_replication_role=origin;
set role orchestra_app; select revive_tasks() as "expect 4"; select revive_tasks() as "expect 0"; reset role;
select t.title from tasks t join jobs j on j.payload->>'taskId'=t.id::text and j.payload?'_revived' order by 1;
insert into jobs(tenant_id,type,payload) select tenant_id,'worker.run',payload from jobs, generate_series(1,2) where payload?'_revived' and payload->>'taskId' like '%01';
update jobs set status='done' where payload?'_revived'; alter table tasks disable trigger user; update tasks set updated_at=now()-interval '1h' where title='lost queued';
set role orchestra_app; select revive_tasks() as "expect 0"; reset role; select status as "expect failed" from tasks where title='lost queued';
