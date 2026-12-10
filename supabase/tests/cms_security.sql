-- Run on an isolated migrated database as its owner. Fixture rows are rolled back.
begin;
create function pg_temp.check_that(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception '回归失败：%',label; end if; end $$;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001');
insert into public.cms_admins(user_id) values('00000000-0000-4000-8000-000000000001');

select pg_temp.check_that(not has_table_privilege('anon','public.cms_items','select'),'匿名档案不可读');
select pg_temp.check_that(not has_function_privilege('anon','public.cms_save_items(jsonb)','execute'),'匿名上传不可写');
select pg_temp.check_that(not has_function_privilege('authenticated','public.cms_live_catalog()','execute'),'已登录用户不可直接读取快照');
select pg_temp.check_that(not has_table_privilege('authenticated','public.cms_items','update'),'管理员也不能绕过发布事务');
select pg_temp.check_that(not has_table_privilege('authenticated','public.cms_admins','insert'),'普通账号不能提升权限');
select pg_temp.check_that((select not public from storage.buckets where id='cms-media'),'存储桶为私密');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.check_that(not public.cms_is_admin(),'其他用户没有管理员身份');
do $$ begin
  begin perform public.cms_backup(); raise exception '非管理员读取了备份'; exception when insufficient_privilege then null; end;
  begin insert into storage.objects(bucket_id,name) values('cms-media','00000000-0000-4000-8000-000000000007/thumb.webp');
    raise exception '非管理员可以上传文件'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
select public.cms_save_items('[
 {"kind":"child","id":"fixture-child","data":{"name":"示例","entries":[{"date":"2020-01-02","text":"仅管理员","visibility":"private"},{"date":"2020-01-02","text":"获准公开","visibility":"public"}]}},
 {"kind":"photo","id":"fixture-photo","media_key":"00000000-0000-4000-8000-000000000007","checksum":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","data":{"width":1200,"height":900,"takenAt":"2020-01-02","subjectIds":["fixture-child"],"title":"第一版","downloadAllowed":false}}
]');
select pg_temp.check_that(exists(select 1 from public.cms_items where kind='album' and id='2020-01-02' and not consented),'拍摄日自动建档');
select pg_temp.check_that(not (public.cms_change('publish','[{"kind":"photo","id":"fixture-photo"}]',false)->>'ok')::boolean,'未确认授权时拒绝发布');
select pg_temp.check_that(not (public.cms_change('publish','[{"kind":"photo","id":"fixture-photo"}]',true)->>'ok')::boolean,'缺少派生文件时拒绝发布');
select set_config('cms.test_retry',(select max(id)::text from public.cms_releases),true);
select pg_temp.check_that(exists(select 1 from public.cms_releases where status='failed' and error like '%派生%'),'失败记录可见');
insert into storage.objects(bucket_id,name)
 select 'cms-media','00000000-0000-4000-8000-000000000007/' || variant || '.webp'
 from unnest(array['display','medium','thumb','focus','ambient']) as variant;
do $$ begin
  begin insert into storage.objects(bucket_id,name) values('cms-media','other/private.jpg');
    raise exception '允许不符合规范的文件路径'; exception when insufficient_privilege then null; end;
end $$;
select pg_temp.check_that((public.cms_retry(current_setting('cms.test_retry')::bigint)->>'ok')::boolean,'文件齐全后可重试成功');
select pg_temp.check_that(not (public.cms_change('publish','[{"kind":"child","id":"fixture-child"}]',true)->>'ok')::boolean,'显式私密档案不可发布');
select public.cms_patch_items('child',array['fixture-child'],'{"visibility":"public","searchable":true}');
select pg_temp.check_that((public.cms_change('publish','[{"kind":"child","id":"fixture-child"}]',true)->>'ok')::boolean,'授权成长册发布');
reset role;
set local role service_role;
select pg_temp.check_that(jsonb_array_length(public.cms_live_catalog())=3,'仅返回已发布的相册、成长册、照片');
select pg_temp.check_that(public.cms_media_is_live('00000000-0000-4000-8000-000000000007'),'已发布展示可读');
select pg_temp.check_that(not public.cms_media_is_live('00000000-0000-4000-8000-000000000007',true),'未勾选下载时拒绝下载端点');
select pg_temp.check_that((select cardinality(array(select jsonb_array_elements(data->'entries'))) from public.cms_live_items() where kind='child')=1,'私密成长记录被排除');
reset role;
set local role authenticated;
select public.cms_patch_items('photo',array['fixture-photo'],'{"title":"第二版","downloadAllowed":true}');
select pg_temp.check_that(not (public.cms_change('publish','[{"kind":"photo","id":"fixture-photo","expected_updated_at":"2000-01-01T00:00:00Z"}]',true)->>'ok')::boolean,'拒绝过期的审核内容');
reset role;
set local role service_role;
select pg_temp.check_that((select data->>'title' from public.cms_live_items() where kind='photo')='第一版','新编辑未改动已发布快照');
reset role;
set local role authenticated;
select set_config('cms.test_update',(public.cms_change('publish','[{"kind":"photo","id":"fixture-photo"}]',true)->>'release_id'),true);
select pg_temp.check_that((public.cms_rollback(current_setting('cms.test_update')::bigint)->>'ok')::boolean,'回退已发布的编辑');
reset role;
set local role service_role;
select pg_temp.check_that((select data->>'title' from public.cms_live_items() where kind='photo')='第一版','正确恢复上一版');
reset role;
set local role authenticated;
select public.cms_patch_items('child',array['fixture-child'],'{"entries":[{"date":"2020-01-02","text":"获准公开","visibility":"private"}]}');
reset role;
set local role service_role;
select pg_temp.check_that((select data->'entries' from public.cms_live_items() where kind='child')='[]'::jsonb,'收紧成长手记权限立即生效');
reset role;
set local role authenticated;
select set_config('cms.test_backup',public.cms_backup()::text,true);
select pg_temp.check_that((public.cms_change('trash','[{"kind":"child","id":"fixture-child"}]')->>'ok')::boolean,'回收成长册');
select pg_temp.check_that(not (public.cms_rollback(current_setting('cms.test_update')::bigint)->>'ok')::boolean,'撤销后不能借回退恢复媒体');
select pg_temp.check_that((public.cms_change('restore','[{"kind":"child","id":"fixture-child"}]')->>'ok')::boolean,'恢复成长册为草稿');
reset role;
set local role service_role;
select pg_temp.check_that(not public.cms_media_is_live('00000000-0000-4000-8000-000000000007'),'撤销关联儿童授权后媒体立即关闭');
reset role;
set local role authenticated;
select pg_temp.check_that(public.cms_restore_backup(current_setting('cms.test_backup')::jsonb)=3,'完整元数据恢复');
select pg_temp.check_that((select count(*) from public.cms_items where consented or status<>'draft')=0,'恢复后全部为私密草稿');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
select pg_temp.check_that((select count(*) from public.cms_items)=0,'其他账号不可读草稿');
select pg_temp.check_that((select count(*) from storage.objects where bucket_id='cms-media')=0,'其他账号不可读私密派生文件');
reset role;
set local role service_role;
select pg_temp.check_that(public.cms_live_catalog()='[]'::jsonb,'备份恢复不公开任何项目');
reset role;
rollback;
