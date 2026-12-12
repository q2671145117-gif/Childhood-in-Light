-- Run with a synthetic administrator on an isolated, migrated database.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.cms_admins limit 1),true);
set local role authenticated;

do $$
declare
  key text := 'conflict-' || gen_random_uuid()::text;
  row_doc jsonb;
  stamp timestamptz;
  stale jsonb;
  receipt jsonb;
begin
  if not public.cms_is_admin() then raise exception '本地测试需要虚构管理员'; end if;

  row_doc := jsonb_build_object(
    'kind','settings','id',key,'expected_updated_at',null,'data',jsonb_build_object('title','初稿')
  );
  perform public.cms_save_items(jsonb_build_array(row_doc));
  select updated_at into strict stamp from public.cms_items where kind='settings' and id=key;
  row_doc := row_doc || jsonb_build_object('expected_updated_at',stamp);
  perform public.cms_save_items(jsonb_build_array(jsonb_set(row_doc,'{data,title}','"已保存"')));

  -- A second editor submits the previous version, along with another new record.
  begin
    perform public.cms_save_items(jsonb_build_array(
      jsonb_build_object('kind','child','id',key,'data',jsonb_build_object('name','虚构样例')),
      row_doc
    ));
    raise exception '旧版本覆盖了较新草稿';
  exception when sqlstate 'PT409' then
    if sqlerrm <> '该记录已发生变化，请刷新后再保存' then raise; end if;
  end;

  if (select data->>'title' from public.cms_items where kind='settings' and id=key) is distinct from '已保存'
    or exists(select from public.cms_items where kind='child' and id=key)
    then raise exception '版本冲突后未完整回滚批次'; end if;

  -- Photo operations retain their established failed-review receipt contracts.
  perform public.cms_save_items(jsonb_build_array(jsonb_build_object(
    'kind','photo','id',key,'media_key',gen_random_uuid(),
    'checksum',repeat(replace(gen_random_uuid()::text,'-',''),2),
    'data','{"takenAt":"2099-06-01","width":800,"height":600}'::jsonb
  )));
  stale := jsonb_build_array(jsonb_build_object(
    'id',key,'expected_updated_at','2000-01-01T00:00:00Z','changes',jsonb_build_object('activity','旧活动')
  ));
  receipt := public.cms_move_photos(stale);
  if receipt->>'ok' is distinct from 'false' or receipt->>'error' is distinct from '该照片已被修改，请刷新后重试'
    then raise exception '未拒绝过期的移动请求'; end if;
  receipt := public.cms_publish_upload(stale,true);
  if receipt->>'ok' is distinct from 'false' or receipt->>'error' is distinct from '该照片已被修改，请刷新后重新审核'
    then raise exception '未拒绝过期的发布请求'; end if;
  if not exists(select from public.cms_items where kind='photo' and id=key
      and status='draft' and not consented and not (data ? 'activity'))
    then raise exception '过期的请求改动了草稿'; end if;
end $$;
rollback;
