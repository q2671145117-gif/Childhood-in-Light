-- Keep the reviewed chapter and photo workflow as the implementation for those records.
-- These private functions retain their body and run under the existing release lock.
alter function public.cms_plan_home_release(jsonb) set schema cms_private;
alter function cms_private.cms_plan_home_release(jsonb) rename to plan_home_chapters_release;
alter function public.cms_publish_home(jsonb,jsonb,boolean) set schema cms_private;
alter function cms_private.cms_publish_home(jsonb,jsonb,boolean) rename to publish_home_chapters;

revoke all on function cms_private.plan_home_chapters_release(jsonb),
  cms_private.publish_home_chapters(jsonb,jsonb,boolean) from public,anon,authenticated,service_role;

create function public.cms_plan_home_release(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  chapters jsonb;
  style jsonb;
  style_count int;
  plan jsonb;
  current_style public.cms_items%rowtype;
  problem text;
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以审核首页发布' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 7 then
    raise exception '请选择要发布的首页章节或全局样式';
  end if;

  select coalesce(jsonb_agg(item) filter (where item->>'kind' is distinct from 'settings'),'[]'),
    count(*) filter (where item->>'kind'='settings')
    into chapters,style_count from jsonb_array_elements(p_items) item;

  if style_count>1 then raise exception '一次只能提交一份首页全局样式'; end if;
  if jsonb_array_length(chapters)>0 then
    plan:=cms_private.plan_home_chapters_release(chapters);
  else
    plan:='{"photos":[],"errors":[]}';
  end if;

  if style_count=1 then
    select item into strict style from jsonb_array_elements(p_items) item where item->>'kind'='settings';
    if style->>'id' is distinct from 'home-style' or not (style ? 'expected_updated_at') or
      jsonb_typeof(style->'data') is distinct from 'object' then
      raise exception '请选择有效的首页全局样式';
    end if;
    if (style->'data')-array['visibility','mood','environment','overrides'] <> '{}'::jsonb then
      raise exception '首页全局样式含有无效的属性';
    end if;

    select * into current_style from public.cms_items where kind='settings' and id='home-style';
    if current_style.deleted_at is not null then
      problem:='首页全局样式已移入回收站';
    elsif current_style.updated_at is distinct from (style->>'expected_updated_at')::timestamptz then
      problem:='首页全局样式已更改，请加载最新草稿后重新确认';
    end if;

    if problem is not null then
      plan:=jsonb_set(plan,'{errors}',(plan->'errors')||jsonb_build_array(problem));
    end if;
  end if;
  return plan;
end $$;

create function public.cms_publish_home(p_items jsonb,p_photos jsonb,p_consent boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  style jsonb;
  style_target constant jsonb:='[{"kind":"settings","id":"home-style"}]';
  chapters jsonb;
  plan jsonb;
  requested_targets jsonb;
  receipt jsonb;
  release bigint;
  message text;
begin
  perform cms_private.require_admin();

  -- Existing clients sending only chapter rows retain the exact previous behavior.
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception '请选择要发布的首页章节或全局样式';
  end if;
  select item into style from jsonb_array_elements(p_items) item where item->>'kind'='settings';
  if style is null then return cms_private.publish_home_chapters(p_items,p_photos,p_consent); end if;

  plan:=public.cms_plan_home_release(p_items);
  select coalesce(jsonb_agg(item),'[]') into chapters
    from jsonb_array_elements(p_items) item where item->>'kind'='chapter';
  if jsonb_typeof(p_photos) is distinct from 'array' or jsonb_array_length(p_photos)>24 then
    raise exception '需要公开的照片清单无效';
  end if;
  select jsonb_agg(item) into requested_targets from (
    select jsonb_build_object('kind',row->>'kind','id',row->>'id') item
      from jsonb_array_elements(p_items) row
    union all
    select jsonb_build_object('kind','photo','id',photo->>'id','scope',photo->>'scope')
      from jsonb_array_elements(p_photos) photo where not (photo ? 'reuse_live_version')
  ) requested;

  begin
    if p_consent is not true then raise exception '请确认首页发布'; end if;
    if jsonb_array_length(plan->'errors')>0 then raise exception '%',plan->'errors'->>0; end if;

    if jsonb_array_length(chapters)>0 then
      receipt:=cms_private.publish_home_chapters(chapters,p_photos,true);
      if receipt->>'ok' is distinct from 'true' then raise exception '%',receipt->>'error'; end if;
      release:=(receipt->>'release_id')::bigint;
      update public.cms_releases set targets=targets||style_target where id=release;
    else
      if jsonb_array_length(p_photos)>0 then raise exception '仅发布全局样式时无需公开照片'; end if;
      insert into public.cms_releases(action,targets,status,actor,consent_confirmed)
        values('publish',style_target,'pending',auth.uid(),true) returning id into release;
    end if;

    perform set_config('cms.release_id',release::text,true);
    perform cms_private.save_item(jsonb_build_object('kind','settings','id','home-style',
      'data',(style->'data')||'{"visibility":"public"}'::jsonb,'expected_updated_at',style->'expected_updated_at'));
    perform cms_private.publish_item('settings','home-style');
    update public.cms_releases set status='success' where id=release;
  exception when others then
    get stacked diagnostics message=message_text;
    insert into public.cms_releases(action,targets,status,actor,error,consent_confirmed)
      values('review',requested_targets,'failed',auth.uid(),message,coalesce(p_consent,false)) returning id into release;
  end;
  perform set_config('cms.release_id','',true);
  return jsonb_strip_nulls(jsonb_build_object('ok',message is null,'release_id',release,'error',message));
end $$;

revoke all on function public.cms_plan_home_release(jsonb),public.cms_publish_home(jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.cms_plan_home_release(jsonb),public.cms_publish_home(jsonb,jsonb,boolean)
  to authenticated;

notify pgrst, 'reload schema';
