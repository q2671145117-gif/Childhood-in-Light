-- Exact file matching and reserved storage paths for concurrent administrator uploads.
create table cms_private.photo_import_claims (
  checksum text primary key check (checksum ~ '^[0-9a-f]{64}$'),
  media_key uuid not null unique
);
create index cms_asset_owner_checksum on cms_private.asset_owners(checksum);
create index cms_photo_release_history on cms_private.release_changes(id)
  where kind='photo' and (previous is not null or result is not null);

create function cms_private.photo_media_ready(p_key uuid) returns boolean
language sql stable set search_path='' as $$
  select (select count(*) from storage.objects
    where bucket_id='cms-media' and name in (
      select p_key::text || '/' || variant || '.webp'
      from unnest(array['display','medium','thumb','focus','ambient']) as variant
    )) = 5;
$$;

create function cms_private.photo_match(p_checksum text) returns jsonb
language plpgsql stable set search_path='' as $$
declare
  item public.cms_items%rowtype;
  published cms_private.live%rowtype;
  exact_live boolean := false;
  is_public boolean;
  has_history boolean;
  matched_doc jsonb;
begin
  if p_checksum is null or p_checksum !~ '^[0-9a-f]{64}$' then raise exception '文件校验值无效'; end if;
  select i.* into item from public.cms_items i where i.kind='photo' and i.checksum=p_checksum;
  if found then
    select l.* into published from cms_private.live l where l.kind='photo' and l.id=item.id;
  else
    -- A replaced draft can coexist with an older published copy of the same upload.
    select l.* into published
    from cms_private.asset_owners owner join cms_private.live l on l.kind='photo' and l.media_key=owner.media_key
    where owner.checksum=p_checksum order by l.published_at desc,l.id limit 1;
    if published.id is null then return null; end if;
    select i.* into strict item from public.cms_items i where i.kind='photo' and i.id=published.id;
    exact_live := true;
  end if;

  is_public := published.id is not null and item.consented and item.deleted_at is null
    and cms_private.photo_is_visible(item.id,published.data);
  has_history := published.id is not null or exists (
    select 1 from cms_private.release_changes where kind='photo' and id=item.id and (previous is not null or result is not null)
  );
  matched_doc := case when exact_live then published.data else item.data end;
  return jsonb_build_object(
    'item',to_jsonb(item),'state',case when item.deleted_at is not null then 'trash'
      when is_public then 'published' when has_history then 'unpublished' else 'draft' end,
    'has_publication_history',has_history,
    'media_ready',cms_private.photo_media_ready(case when exact_live then published.media_key else item.media_key end),
    'live_media_matches',is_public and (exact_live or item.media_key=published.media_key),
    'placement',jsonb_strip_nulls(jsonb_build_object(
      'title',matched_doc->'title','takenAt',matched_doc->'takenAt','photographerType',matched_doc->'photographerType',
      'homeOnly',matched_doc->'homeOnly','teacherGroup',matched_doc->'teacherGroup','category',matched_doc->'category',
      'activity',matched_doc->'activity')),
    'matched_live',exact_live);
end $$;

create function public.cms_photo_match(p_checksum text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以检查重复照片' using errcode='42501'; end if;
  return cms_private.photo_match(p_checksum);
end $$;

create function public.cms_claim_photo_import(p_checksum text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare matched jsonb; reserved uuid;
begin
  perform cms_private.require_admin();
  matched := cms_private.photo_match(p_checksum);
  if matched is not null then return jsonb_build_object('match',matched); end if;
  select media_key into reserved from cms_private.photo_import_claims where checksum=p_checksum;
  -- A previously finalized key stays attached to its original photo identity.
  if reserved is null or exists(select 1 from cms_private.asset_owners where media_key=reserved) then
    reserved := gen_random_uuid();
    insert into cms_private.photo_import_claims(checksum,media_key) values(p_checksum,reserved)
    on conflict(checksum) do update set media_key=excluded.media_key;
  end if;
  return jsonb_build_object('match',null,'media_key',reserved);
end $$;

create function cms_private.photo_classification(p_doc jsonb,p_changes jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare field text; val jsonb; doc jsonb; target text;
begin
  if jsonb_typeof(p_changes) is distinct from 'object' then raise exception '照片调整内容格式无效'; end if;
  for field,val in select key,value from jsonb_each(p_changes) loop
    case field
      when 'photographerType' then
        if (val #>> '{}') not in ('teacher','child') or jsonb_typeof(val)<>'string' then raise exception '摄影来源无效'; end if;
      when 'takenAt' then
        target := val #>> '{}';
        if jsonb_typeof(val)<>'string' or target !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '拍摄日期无效'; end if;
        begin
          if to_char(target::date,'YYYY-MM-DD')<>target then raise exception '拍摄日期无效'; end if;
        exception when datetime_field_overflow or invalid_datetime_format then
          raise exception '拍摄日期无效';
        end;
      when 'teacherGroup' then
        if val<>'null' and (jsonb_typeof(val)<>'string' or (val #>> '{}') not in ('','daily','activity','portrait','painting','handcraft')) then
          raise exception '摄影分类无效';
        end if;
      when 'themes' then
        if val<>'null' then
          if jsonb_typeof(val)<>'array' or jsonb_array_length(val)>40 then raise exception '摄影主题无效'; end if;
          if exists(select 1 from jsonb_array_elements(val) as theme where jsonb_typeof(theme)<>'string' or length(theme #>> '{}')>200) then
            raise exception '摄影主题无效';
          end if;
        end if;
      when 'photographerId','photographerLabel','category','activity','theme' then
        if val<>'null' and (jsonb_typeof(val)<>'string' or length(val #>> '{}')>200) then raise exception '照片分类字段无效'; end if;
      else raise exception '批量整理仅支持修改摄影来源、分类、拍摄日期、活动和主题';
    end case;
  end loop;

  -- Remove explicit clears only; keep unrelated fields, including any pre-existing values of null.
  doc := (p_doc - array(select key from jsonb_each(p_changes) where value='null')) || jsonb_strip_nulls(p_changes);
  if p_changes ? 'photographerType' and doc->>'photographerType' is distinct from coalesce(p_doc->>'photographerType','teacher') then
    if not (p_changes ? 'photographerId') then doc := doc - 'photographerId'; end if;
    if doc->>'photographerType'='child' or not (p_changes ? 'photographerLabel') then
      doc := doc - 'photographerLabel';
    end if;
  end if;
  if p_changes ? 'takenAt' then
    doc := doc || jsonb_build_object('albumId',doc->>'takenAt');
  end if;
  if p_changes ?| array['photographerType','photographerId'] and doc->>'photographerType'='child'
    and nullif(doc->>'photographerId','') is not null and not exists (
      select 1 from public.cms_items where kind='child' and id=doc->>'photographerId' and deleted_at is null
    ) then raise exception '所选摄影者对应的成长档案不存在，请重新选择或留空'; end if;
  return doc;
end $$;

create function cms_private.apply_photo_changes(p_items jsonb,p_restore boolean) returns jsonb
language plpgsql set search_path='' as $$
declare
  target jsonb;
  item public.cms_items%rowtype;
  current_live cms_private.live%rowtype;
  patch jsonb;
  working_doc jsonb;
  live_doc jsonb;
  is_public boolean;
  report bigint;
  message text;
  changed integer := 0;
  changed_live integer := 0;
  targets jsonb;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 1000 then
    raise exception '每批可操作 1 至 1000 张照片';
  end if;
  if (select count(distinct v->>'id') from jsonb_array_elements(p_items) as v) <> jsonb_array_length(p_items) then
    raise exception '所选照片无效或存在重复记录';
  end if;
  select jsonb_agg(jsonb_build_object('kind','photo','id',v->>'id','metadata_only',not p_restore)) into targets
  from jsonb_array_elements(p_items) as v;
  insert into public.cms_releases(action,targets,status,actor)
  values (case when p_restore then 'restore' else 'move' end,targets,'pending',auth.uid()) returning id into report;
  begin
    perform set_config('cms.release_id',report::text,true);
    for target in select value from jsonb_array_elements(p_items) loop
      select * into item from public.cms_items where kind='photo' and id=target->>'id';
      if not found or (item.deleted_at is not null) is distinct from p_restore then
        raise exception '所选照片不在当前目录，请刷新后重试';
      end if;
      if (target->>'expected_updated_at') is null
        or item.updated_at is distinct from (target->>'expected_updated_at')::timestamptz then
        raise exception '该照片已被修改，请刷新后重试' using errcode='40001';
      end if;
      patch := coalesce(target->'changes','{}'::jsonb);
      working_doc := cms_private.photo_classification(item.data,patch);
      if p_restore then
        if not cms_private.photo_media_ready(item.media_key) then
          raise exception '原有派生文件不完整，请选择原文件补齐后再恢复';
        end if;
        -- Restoring an archive never reverses a consent withdrawal.
        delete from cms_private.live where kind='photo' and id=item.id;
        update public.cms_items set deleted_at=null,
          data=working_doc || '{"visibility":"private"}'::jsonb,
          status='draft',consented=false,published_at=null,
          revoked_at=coalesce(revoked_at,clock_timestamp()),updated_at=clock_timestamp()
        where kind='photo' and id=item.id;
        changed := changed+1;
      else
        select * into current_live from cms_private.live where kind='photo' and id=item.id;
        is_public := current_live.id is not null and item.consented
          and (item.data->>'visibility') is distinct from 'private'
          and cms_private.photo_is_visible(item.id,current_live.data);
        live_doc := current_live.data;
        if is_public then
          live_doc := cms_private.photo_classification(current_live.data,patch);
          -- A subscriber-approved photo is not approval to publish a new child's identity.
          if patch ?| array['photographerType','photographerId'] and live_doc->>'photographerType'='child'
            and nullif(live_doc->>'photographerId','') is not null and not exists (
              select 1 from cms_private.live l join public.cms_items i using(kind,id)
              where l.kind='child' and l.id=live_doc->>'photographerId' and i.consented and i.deleted_at is null
                and l.data->>'visibility'='public' and l.data->'searchable'='true'::jsonb
            ) then raise exception '该摄影者尚未授权公开，请在此处留空摄影者或单独保存照片草稿'; end if;
          if patch ? 'takenAt' and (live_doc->'homeOnly') is distinct from 'true'::jsonb then
            if not cms_private.album_is_live(live_doc->>'albumId') then
              insert into public.cms_items(kind,id,data)
              values('album',live_doc->>'albumId',jsonb_build_object('date',live_doc->>'albumId','title',live_doc->>'albumId'))
              on conflict do nothing;
              perform cms_private.publish_item('album',live_doc->>'albumId',true);
            end if;
          end if;
        end if;
        if is_public and live_doc is distinct from current_live.data then
          update cms_private.live set data=live_doc where kind='photo' and id=item.id;
          changed_live := changed_live+1;
        end if;
        if working_doc is distinct from item.data then
          update public.cms_items set data=working_doc,updated_at=clock_timestamp() where kind='photo' and id=item.id;
        end if;
        if working_doc is distinct from item.data or (is_public and live_doc is distinct from current_live.data) then
          changed := changed+1;
        end if;
      end if;
      if patch ? 'takenAt' then
        insert into public.cms_items(kind,id,data)
          values('album',working_doc->>'albumId',jsonb_build_object('date',working_doc->>'albumId','title',working_doc->>'albumId'))
          on conflict do nothing;
      end if;
    end loop;
    update public.cms_releases
      set status='success',action=case when changed_live>0 then 'publish' else action end
      where id=report;
  exception when others then
    get stacked diagnostics message = message_text;
    changed := 0;
    changed_live := 0;
    update public.cms_releases set status='failed',action='review',error=message where id=report;
  end;
  perform set_config('cms.release_id','',true);
  return jsonb_strip_nulls(jsonb_build_object('ok',message is null,'release_id',report,'error',message,'moved',changed,'published',changed_live));
end $$;

create function public.cms_move_photos(p_items jsonb) returns jsonb
language sql security definer set search_path='' as $$
  select cms_private.apply_photo_changes(p_items,false);
$$;

create function public.cms_restore_photos(p_items jsonb) returns jsonb
language sql security definer set search_path='' as $$
  select cms_private.apply_photo_changes(p_items,true);
$$;

-- Restored files remain private until explicitly selected and re-authorized in the batch review.
create function public.cms_publish_upload(p_targets jsonb,p_consent boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  targets jsonb;
  target jsonb;
  item public.cms_items%rowtype;
  result jsonb;
  report bigint;
  message text;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_targets) is distinct from 'array' or jsonb_array_length(p_targets) not between 1 and 1000 then
    raise exception '每批可发布 1 至 1000 张照片';
  end if;
  if (select count(distinct v->>'id') from jsonb_array_elements(p_targets) as v) <> jsonb_array_length(p_targets) then
    raise exception '所选照片无效或存在重复记录';
  end if;
  select jsonb_agg(jsonb_build_object('kind','photo','id',v->>'id','expected_updated_at',v->>'expected_updated_at'))
    into targets from jsonb_array_elements(p_targets) as v;
  begin
    if p_consent is not true then raise exception '请先核实并确认公开授权'; end if;
    for target in select value from jsonb_array_elements(p_targets) loop
      select * into item from public.cms_items where kind='photo' and id=target->>'id' and deleted_at is null;
      if not found or item.status<>'draft' then raise exception '所选照片已发布或已移除，请刷新后重新审核'; end if;
      if (target->>'expected_updated_at') is null
        or item.updated_at is distinct from (target->>'expected_updated_at')::timestamptz then
        raise exception '该照片已被修改，请刷新后重新审核' using errcode='40001';
      end if;
      if item.data->'homeOnly'='true'::jsonb or exists (
        select 1 from cms_private.live l where l.kind='photo' and l.id=item.id and l.data->'homeOnly'='true'::jsonb
      ) then raise exception '仅首页展示的照片请在首页编辑器发布'; end if;
      if item.data->>'visibility'='private' then
        if target->'allowPrivate' is distinct from 'true'::jsonb then
          raise exception '仅管理员可见的照片需要重新勾选并确认公开授权';
        end if;
        update public.cms_items set data=data || '{"visibility":"public"}'::jsonb where kind='photo' and id=item.id;
      end if;
    end loop;
    result := public.cms_change('publish',targets,true);
    if result->'ok' is distinct from 'true'::jsonb then raise exception '%',coalesce(result->>'error','发布失败'); end if;
    return result;
  exception when others then
    get stacked diagnostics message=message_text;
  end;
  insert into public.cms_releases(action,targets,status,actor,error,consent_confirmed)
    values('review',targets,'failed',auth.uid(),message,coalesce(p_consent,false)) returning id into report;
  return jsonb_build_object('ok',false,'release_id',report,'error',message);
end $$;

revoke all on function cms_private.photo_media_ready(uuid),cms_private.photo_match(text),
  cms_private.photo_classification(jsonb,jsonb),cms_private.apply_photo_changes(jsonb,boolean)
  from public,anon,authenticated;
revoke all on function public.cms_photo_match(text),public.cms_claim_photo_import(text),
  public.cms_move_photos(jsonb),public.cms_restore_photos(jsonb),public.cms_publish_upload(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.cms_photo_match(text),public.cms_claim_photo_import(text),
  public.cms_move_photos(jsonb),public.cms_restore_photos(jsonb),public.cms_publish_upload(jsonb,boolean) to authenticated;
