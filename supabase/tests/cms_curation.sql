-- Run on an isolated Supabase with psql -v ON_ERROR_STOP=1. All fixtures roll back.
begin;
do $$
begin
  if has_function_privilege('anon','public.cms_upload_result(uuid,integer,integer)','execute')
    or has_function_privilege('anon','public.cms_storage_report()','execute')
    or has_function_privilege('anon','public.cms_publish_reviewed(jsonb,boolean)','execute')
    then raise exception '匿名角色取得了后台执行权限'; end if;
end $$;
select set_config('request.jwt.claim.sub',(select user_id::text from public.cms_admins limit 1),true);
do $$
declare initial integer; result jsonb; stamp timestamptz; stats jsonb; item jsonb; before_doc jsonb;
begin
  if not public.cms_is_admin() then raise exception '本地测试需要一个已绑定的虚构管理员'; end if;
  stats:=public.cms_storage_report();
  initial:=(stats->>'failed30d')::int;
  perform public.cms_upload_result('27944d11-8f9d-4d38-9178-bbb7347a62a2',3,30);
  perform public.cms_upload_result('27944d11-8f9d-4d38-9178-bbb7347a62a2',3,30);
  if (public.cms_storage_report()->>'failed30d')::int<>initial+3 then raise exception '失败计数重复'; end if;
  if (stats->>'files')::int<>(select count(*) from storage.objects where bucket_id='cms-media') then raise exception '存储计数不符'; end if;
  select updated_at,data into stamp,before_doc from public.cms_items where kind='chapter' and id='opening';
  item:=jsonb_build_object('kind','chapter','id','opening','expected_updated_at',stamp,'data',jsonb_build_object('title','隔离展览','visibility','public'));
  result:=public.cms_publish_reviewed(jsonb_build_array(item),false);
  if result->>'ok'<>'false' then raise exception '绕过了公开确认'; end if;
  result:=public.cms_publish_reviewed(jsonb_build_array(item,
    jsonb_build_object('kind','settings','id','page-young','expected_updated_at',(select updated_at from public.cms_items where kind='settings' and id='page-young'),
      'data',jsonb_build_object('coverId','cms33-test-missing-authorized-photo','visibility','public'))),true);
  if result->>'ok'<>'false' or (select data from public.cms_items where kind='chapter' and id='opening') is distinct from before_doc
    then raise exception '失败批次不具有原子性'; end if;
  result:=public.cms_publish_reviewed(jsonb_build_array(item),true);
  if (result->>'ok')::boolean is distinct from true then raise exception '策展发布失败：%',result->>'error'; end if;
  result:=public.cms_publish_reviewed(jsonb_build_array(item),true);
  if result->>'ok'<>'false' then raise exception '旧版覆盖了新版'; end if;
end $$;
rollback;
