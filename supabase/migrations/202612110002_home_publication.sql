-- Keep existing authorization, working copies and storage intact.
-- Home-only is a scope on the live snapshot. A current approved chapter must still reference it.

create function cms_private.album_is_live(p_id text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from cms_private.live a join public.cms_items i using(kind,id)
    where a.kind='album' and a.id=p_id and i.consented and i.deleted_at is null);
$$;

create function cms_private.photo_is_visible(p_id text,p_data jsonb) returns boolean
language sql stable security definer set search_path='' as $$
  select case when p_data->'homeOnly'='true'::jsonb then exists(
    select 1 from cms_private.live c join public.cms_items i using(kind,id)
    where c.kind='chapter' and c.id in ('opening','perspectives','little-view','memories','growth-moments','future')
      and c.data->>'visibility'='public' and i.consented and i.deleted_at is null
      and (p_id in (c.data->>'imageId',c.data->>'echoId',c.data->>'backgroundId')
        or (c.id='opening' and p_id=c.data->>'foregroundId'))
  ) else cms_private.album_is_live(p_data->>'albumId') end;
$$;

create or replace function cms_private.withdraw(p_kind text,p_id text) returns void
language plpgsql set search_path='' as $$
declare restricted_to_home boolean;
begin
  -- Archive consent can cover captions and the image itself. Withdraw related live media too.
  if p_kind in ('album','child') then
    with removed as (
      delete from cms_private.live l where l.kind='photo' and (
        (p_kind='album' and l.data->>'albumId'=p_id and (l.data->'homeOnly') is distinct from 'true'::jsonb) or
        (p_kind='child' and ((l.data->'subjectIds') ? p_id or l.data->>'creatorId'=p_id or
          (l.data->>'photographerType'='child' and l.data->>'photographerId'=p_id))))
      returning id,data
    ) update public.cms_items i set consented=false,status='draft',published_at=null,
      data=case when removed.data->'homeOnly'='true'::jsonb then i.data || '{"homeOnly":true}'::jsonb else i.data end,
      revoked_at=clock_timestamp(),updated_at=clock_timestamp()
      from removed where i.kind='photo' and i.id=removed.id;
  end if;
  delete from cms_private.live where kind=p_kind and id=p_id returning data->'homeOnly'='true'::jsonb into restricted_to_home;
  update public.cms_items set status='draft',consented=false,published_at=null,
    data=case when p_kind='photo' and restricted_to_home then data || '{"homeOnly":true}'::jsonb else data end,
    revoked_at=clock_timestamp(),updated_at=clock_timestamp()
    where kind=p_kind and id=p_id;
end $$;

create function cms_private.publish_item(p_kind text,p_id text,p_auto_album boolean,p_photo_scope text) returns void
language plpgsql set search_path='' as $$
declare
  item public.cms_items%rowtype; doc jsonb; stamp timestamptz := clock_timestamp();
begin
  select * into item from public.cms_items where kind=p_kind and id=p_id and deleted_at is null;
  if not found then raise exception '记录不存在或已移至回收站'; end if;
  if item.data->>'visibility'='private' then raise exception '所选档案为仅管理员可见，请先调整公开范围并保存'; end if;
  if p_kind='child' and ((item.data->'searchable') is distinct from 'true'::jsonb or
    coalesce(jsonb_typeof(item.data->'name')<>'string',true) or btrim(coalesce(item.data->>'name',''))='') then
    raise exception '成长册缺少已授权公开的昵称';
  end if;
  doc := item.data || jsonb_build_object('visibility','public');
  if p_auto_album then
    if p_kind <> 'album' or item.revoked_at is not null then raise exception '此日期相册已撤销授权，请先审核并发布相册'; end if;
    -- Publishing one photo never publishes unrelated draft descriptions or custom covers.
    doc := jsonb_build_object('date',p_id,'title',p_id,'visibility','public');
  elsif p_kind='photo' then
    perform cms_private.assert_media(item.media_key);
    if p_photo_scope='home' or (p_photo_scope is null and
      (doc->'homeOnly'='true'::jsonb or exists (select 1 from cms_private.live
        where kind='photo' and id=p_id and data->'homeOnly'='true'::jsonb))) then
      doc := doc || '{"homeOnly":true}'::jsonb;
    else
      doc := doc - 'homeOnly';
    end if;
    if (doc->'homeOnly') is distinct from 'true'::jsonb and
       not cms_private.album_is_live(doc->>'albumId') then
      perform cms_private.publish_item('album',doc->>'albumId',true);
    end if;
  elsif p_kind='child' then
    doc := doc || jsonb_build_object('entries',coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('date',e->>'date','text',e->>'text','visibility','public','publishedAt',e->>'publishedAt')) order by n)
      from jsonb_array_elements(coalesce(doc->'entries','[]'::jsonb)) with ordinality as entry(e,n)
      where e->>'visibility'='public'), '[]'::jsonb));
  elsif p_kind='chapter' then
    if p_id not in ('opening','perspectives','little-view','memories','growth-moments','future') then raise exception '首页章节无效'; end if;
  end if;
  insert into cms_private.live(kind,id,data,media_key,published_at) values(p_kind,p_id,doc,item.media_key,stamp)
  on conflict(kind,id) do update set data=excluded.data,media_key=excluded.media_key,published_at=excluded.published_at;
  update public.cms_items set consented=true,published_at=stamp,updated_at=stamp,
    data=case when p_auto_album then data when p_kind='photo' then doc
      else data || jsonb_build_object('visibility','public') end,
    status=case when p_auto_album and (data-array['date','title','visibility'] <> '{}'::jsonb or data->>'title'<>p_id)
      then 'draft' else 'published' end
    where kind=p_kind and id=p_id;
end $$;

create or replace function cms_private.publish_item(p_kind text,p_id text,p_auto_album boolean default false) returns void
language sql set search_path='' as $$
  select cms_private.publish_item(p_kind,p_id,p_auto_album,null);
$$;

create or replace function cms_private.check_public_refs(p_kind text,p_id text) returns void
language plpgsql set search_path='' as $$
declare
  doc jsonb; ref text; refs text[] := array[]::text[];
begin
  select data into doc from cms_private.live where kind=p_kind and id=p_id;
  if p_kind in ('album','child') then
    refs := array[doc->>'coverId'];
  elsif p_kind='chapter' then
    refs := array[doc->>'imageId', doc->>'echoId', doc->>'foregroundId', doc->>'backgroundId'];
  elsif p_kind='settings' then
    if p_id in ('upload','upload-presets','storage-budget') then
      raise exception '此管理设置仅限后台使用';
    end if;
    refs := array[doc->>'futurePhotoId',doc->>'coverId',doc->>'logoId',doc->>'iconId'];
    if doc ? 'featuredIds' then
      if jsonb_typeof(doc->'featuredIds') <> 'array' then raise exception '精选顺序格式无效'; end if;
      refs := refs || array(select jsonb_array_elements_text(doc->'featuredIds'));
    end if;
  end if;
  foreach ref in array refs loop
    if nullif(ref,'') is not null and not exists (
      select 1 from cms_private.live l join public.cms_items i using(kind,id)
      where l.kind='photo' and l.id=ref and i.deleted_at is null and i.consented
        and (p_kind='chapter' or (l.data->'homeOnly') is distinct from 'true'::jsonb)
        and cms_private.photo_is_visible(l.id,l.data)
    ) then raise exception '配置引用的照片未公开、已撤回或仅限首页展示，请重新选片'; end if;
  end loop;
  if p_kind='album' and nullif(doc->>'coverId','') is not null and not exists (
    select 1 from cms_private.live where kind='photo' and id=doc->>'coverId' and data->>'albumId'=p_id
  ) then raise exception '封面必须属于同一拍摄日'; end if;
  if p_kind='child' and nullif(doc->>'coverId','') is not null and not exists (
    select 1 from cms_private.live where kind='photo' and id=doc->>'coverId'
      and ((data->'subjectIds') ? p_id or data->>'creatorId'=p_id or
           (data->>'photographerType'='child' and data->>'photographerId'=p_id))
  ) then raise exception '成长册封面必须来自本册关联的授权作品'; end if;
end $$;

create or replace function public.cms_rollback(p_release_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare source public.cms_releases%rowtype; change cms_private.release_changes%rowtype;
  snapshot cms_private.live%rowtype; report bigint; msg text; work public.cms_items%rowtype;
begin
  perform cms_private.require_admin();
  select * into strict source from public.cms_releases where id=p_release_id;
  insert into public.cms_releases(action,targets,status,actor,rollback_of) values('rollback',source.targets,'pending',auth.uid(),source.id) returning id into report;
  begin
    if source.status<>'success' or source.action<>'publish' then raise exception '仅成功的发布记录支持版本回退；撤销的授权需要重新确认'; end if;
    perform set_config('cms.release_id',report::text,true);
    for change in select * from cms_private.release_changes where release_id=p_release_id loop
      if (select to_jsonb(l) from cms_private.live l where l.kind=change.kind and l.id=change.id) is distinct from change.result then
        raise exception '该档案已有后续发布或撤销，不能覆盖较新版本';
      end if;
      select * into strict work from public.cms_items where kind=change.kind and id=change.id;
      if work.deleted_at is not null or not work.consented or (change.previous is not null and
           work.revoked_at >= (change.previous->>'published_at')::timestamptz) then raise exception '历史版本已撤销授权，请重新审核'; end if;
      if change.previous is not null and change.kind='photo' then
        perform cms_private.assert_media((change.previous->>'media_key')::uuid);
        if (change.previous->'data'->'homeOnly') is distinct from 'true'::jsonb
          and exists(select 1 from public.cms_items a where a.kind='album' and a.id=change.previous->'data'->>'albumId'
          and (a.deleted_at is not null or a.revoked_at >= (change.previous->>'published_at')::timestamptz))
          then raise exception '历史影像所在相册已撤销，请重新审核'; end if;
        if exists(select 1 from public.cms_items c where c.kind='child' and
          (c.deleted_at is not null or c.revoked_at >= (change.previous->>'published_at')::timestamptz) and
          ((change.previous->'data'->'subjectIds') ? c.id or change.previous->'data'->>'creatorId'=c.id or
            (change.previous->'data'->>'photographerType'='child' and change.previous->'data'->>'photographerId'=c.id)))
          then raise exception '历史影像关联的儿童档案已撤销，请重新审核'; end if;
      end if;
      -- A date or child may have acquired more public photos since this release.
      if change.previous is null and change.kind in ('album','child') and exists(
        select 1 from cms_private.live l where l.kind='photo' and
          ((change.kind='album' and l.data->>'albumId'=change.id and (l.data->'homeOnly') is distinct from 'true'::jsonb) or
           (change.kind='child' and ((l.data->'subjectIds') ? change.id or l.data->>'creatorId'=change.id or
              (l.data->>'photographerType'='child' and l.data->>'photographerId'=change.id))))
          and not exists (
            select 1 from cms_private.release_changes c where c.release_id=p_release_id and c.kind='photo' and c.id=l.id
              and (c.previous is null or case change.kind
                when 'album' then c.previous->'data'->>'albumId' is distinct from change.id
                  or c.previous->'data'->'homeOnly'='true'::jsonb
                when 'child' then not coalesce(
                  (c.previous->'data'->'subjectIds') ? change.id
                  or c.previous->'data'->>'creatorId'=change.id
                  or (c.previous->'data'->>'photographerType'='child' and c.previous->'data'->>'photographerId'=change.id),false)
                else false end)
          )
      ) then raise exception '后续公开照片仍使用此档案，请先处理这些照片'; end if;
    end loop;
    for change in select * from cms_private.release_changes where release_id=p_release_id loop
      if change.previous is null then
        delete from cms_private.live where kind=change.kind and id=change.id;
        update public.cms_items set status='draft',consented=false,published_at=null,revoked_at=clock_timestamp(),updated_at=clock_timestamp()
          where kind=change.kind and id=change.id;
      else
        select * into snapshot from jsonb_populate_record(null::cms_private.live,change.previous);
        update cms_private.live set data=snapshot.data,media_key=snapshot.media_key,published_at=snapshot.published_at where kind=change.kind and id=change.id;
        update public.cms_items set status='draft',published_at=snapshot.published_at,updated_at=clock_timestamp(),
          data=case when change.kind='photo' and snapshot.data->'homeOnly'='true'::jsonb
            then data || '{"homeOnly":true}'::jsonb else data end
          where kind=change.kind and id=change.id;
      end if;
    end loop;
    for change in select * from cms_private.release_changes where release_id=p_release_id and previous is not null loop
      perform cms_private.check_public_refs(change.kind,change.id);
      if change.kind='photo' and (change.previous->'data'->'homeOnly') is distinct from 'true'::jsonb
        and not cms_private.album_is_live(change.previous->'data'->>'albumId')
        then raise exception '历史照片对应相册已撤销'; end if;
    end loop;
    update public.cms_releases set status='success' where id=report;
  exception when others then
    get stacked diagnostics msg=message_text;
    update public.cms_releases set status='failed',error=msg where id=report;
  end;
  perform set_config('cms.release_id','',true);
  return jsonb_strip_nulls(jsonb_build_object('ok',msg is null,'release_id',report,'error',msg));
end $$;

create or replace function public.cms_live_items()
returns table(kind text,id text,data jsonb,media_key uuid,published_at timestamptz)
language sql stable security definer set search_path='' as $$
  select l.kind,l.id,l.data,l.media_key,l.published_at
  from cms_private.live l join public.cms_items i using(kind,id)
  where i.consented and i.deleted_at is null
    and (l.kind<>'photo' or cms_private.photo_is_visible(l.id,l.data));
$$;

create or replace function public.cms_media_is_live(p_media_key uuid,p_download boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from cms_private.live l join public.cms_items i using(kind,id)
    where l.kind='photo' and l.media_key=p_media_key and i.consented and i.deleted_at is null
      and cms_private.photo_is_visible(l.id,l.data)
      and (p_download is false or ((l.data->'homeOnly') is distinct from 'true'::jsonb
        and l.data->'downloadAllowed'='true'::jsonb))
  );
$$;

create function public.cms_plan_home_release(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; problems jsonb;
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以审核首页发布' using errcode='42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 6
    then raise exception '请选择要发布的首页章节'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) target
    where jsonb_typeof(target) is distinct from 'object' or target->>'kind' is distinct from 'chapter'
      or coalesce(target->>'id','') not in ('opening','perspectives','little-view','memories','growth-moments','future')
      or jsonb_typeof(target->'data') is distinct from 'object' or not (target ? 'expected_updated_at')
  ) or exists (select 1 from jsonb_array_elements(p_items) target group by target->>'id' having count(*)>1)
    then raise exception '请选择有效且未重复的首页章节'; end if;

  select coalesce(jsonb_agg(message),'[]'::jsonb) into problems from (
    select case when w.deleted_at is not null then '所选章节已移入回收站'
      else '所选章节已更改，请加载最新草稿后重新确认' end as message
    from jsonb_array_elements(p_items) target left join public.cms_items w on w.kind='chapter' and w.id=target->>'id'
    where w.deleted_at is not null or w.updated_at is distinct from (target->>'expected_updated_at')::timestamptz
  ) issues;

  with refs as (
    select distinct v.id from jsonb_array_elements(p_items) target
    cross join lateral (values (target->'data'->>'imageId'),(target->'data'->>'echoId'),
      (case when target->>'id'='opening' then target->'data'->>'foregroundId' end),
      (target->'data'->>'backgroundId')) v(id)
    where nullif(v.id,'') is not null
  ), review as (
    select r.id,w.updated_at,w.data,w.status as working_status,w.deleted_at,w.media_key,
      l.data as published_data,l.published_at,l.media_key as live_media_key,a.deleted_at as album_deleted,a.revoked_at as album_revoked,
      a.data->>'visibility' as album_visibility,a.id as album_id,
      coalesce(w.consented and w.deleted_at is null and cms_private.photo_is_visible(l.id,l.data),false)
        and l.id is not null as currently_visible,
      coalesce(w.deleted_at is null and w.data->>'visibility' is distinct from 'private',false)
        and w.id is not null as promotable
    from refs r
      left join public.cms_items w on w.kind='photo' and w.id=r.id
      left join cms_private.live l on l.kind='photo' and l.id=r.id
      left join public.cms_items a on a.kind='album' and a.id=w.data->>'albumId'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'version',r.updated_at,'liveVersion',case when r.currently_visible then r.published_at end,
    'mediaKey',case when r.promotable then r.media_key end,
    'liveMediaKey',case when r.currently_visible then r.live_media_key end,
    'scope',case when r.published_data->'homeOnly'='true'::jsonb then 'home'
      when r.currently_visible then 'catalog' end,
    'title',coalesce(nullif(r.data->>'title',''),nullif(r.data->>'activity',''),r.data->>'takenAt'),
    'takenAt',r.data->>'takenAt',
    'hasDraft',r.currently_visible and r.working_status='draft',
    'canPublishDraft',r.promotable,
    'canPublishCatalog',r.promotable and (cms_private.album_is_live(r.album_id) or
      (r.album_id is not null and r.album_deleted is null and r.album_revoked is null
        and r.album_visibility is distinct from 'private')),
    'status',case when r.updated_at is null or r.deleted_at is not null then 'missing'
      when r.currently_visible then 'live' when r.promotable then 'needs_publish' else 'private' end,
    'reason',case when r.updated_at is null or r.deleted_at is not null then '找不到照片或照片已移入回收站'
      when not r.promotable then '照片明确设为仅管理员可见，保留现有保护'
      when not cms_private.album_is_live(r.album_id) and
        (r.album_id is null or r.album_deleted is not null or r.album_revoked is not null or r.album_visibility='private')
        then '拍摄日相册未获授权公开，可以选择仅在首页展示' end
    ) order by r.id),'[]'::jsonb) into result from review r;
  return jsonb_build_object('photos',result,'errors',problems);
end $$;

-- Consent, draft revisions, referenced media and their scope are confirmed as one release.
create function public.cms_publish_home(p_items jsonb,p_photos jsonb,p_consent boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare plan jsonb; targets jsonb; row_doc jsonb; photo_review jsonb; report bigint; message text;
begin
  perform cms_private.require_admin();
  plan := public.cms_plan_home_release(p_items);
  if jsonb_typeof(p_photos) is distinct from 'array' or jsonb_array_length(p_photos)>24
    then raise exception '需要公开的照片清单无效'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_photos) p
    where jsonb_typeof(p) is distinct from 'object' or nullif(p->>'id','') is null
      or case when p ? 'reuse_live_version' then
        nullif(p->>'reuse_live_version','') is null or p ? 'scope' or p ? 'expected_updated_at'
      else coalesce(p->>'scope','') not in ('home','catalog') or nullif(p->>'expected_updated_at','') is null end
  ) or exists (select 1 from jsonb_array_elements(p_photos) p group by p->>'id' having count(*)>1)
    then raise exception '照片授权范围或版本缺失，请重新核对'; end if;
  select jsonb_agg(item) into targets from (
    select jsonb_build_object('kind','chapter','id',v->>'id') item from jsonb_array_elements(p_items) v
    union all
    select jsonb_build_object('kind','photo','id',v->>'id','scope',v->>'scope')
    from jsonb_array_elements(p_photos) v where not (v ? 'reuse_live_version')
  ) target;
  begin
    if p_consent is not true then raise exception '请先核实并确认公开授权'; end if;
    if jsonb_array_length(plan->'errors')>0 then raise exception '%',plan->'errors'->>0; end if;
    if exists (
      select 1 from jsonb_array_elements(plan->'photos') p
      where p->>'status' in ('private','missing') or
        not exists(select 1 from jsonb_array_elements(p_photos) v where v->>'id'=p->>'id')
    ) then raise exception '部分选片无法公开或未确认授权，请重新核对发布清单'; end if;

    insert into public.cms_releases(action,targets,status,actor,consent_confirmed)
      values('publish',targets,'pending',auth.uid(),true) returning id into report;
    perform set_config('cms.release_id',report::text,true);
    for row_doc in select value from jsonb_array_elements(p_photos) loop
      select value into photo_review from jsonb_array_elements(plan->'photos') where value->>'id'=row_doc->>'id';
      if not found then raise exception '所选照片不属于本次发布'; end if;
      if row_doc ? 'reuse_live_version' then
        if photo_review->>'status' is distinct from 'live' or
          (photo_review->>'liveVersion')::timestamptz is distinct from (row_doc->>'reuse_live_version')::timestamptz
          then raise exception '已公开的照片版本发生变化，请重新核对将要展示的版本'; end if;
        continue;
      end if;
      if photo_review->'canPublishDraft' is distinct from 'true'::jsonb
        then raise exception '所选照片不属于本次可公开的选片'; end if;
      if (photo_review->>'version')::timestamptz is distinct from (row_doc->>'expected_updated_at')::timestamptz
        then raise exception '照片已更改，请重新核对将要公开的版本'; end if;
      if row_doc->>'scope'='catalog' and photo_review->'canPublishCatalog' is distinct from 'true'::jsonb
        then raise exception '拍摄日相册未获授权公开，请选择仅在首页展示'; end if;

      perform cms_private.publish_item('photo',row_doc->>'id',false,row_doc->>'scope');
    end loop;

    for row_doc in select value from jsonb_array_elements(p_items) loop
      perform cms_private.save_item(jsonb_build_object('kind','chapter','id',row_doc->>'id',
        'data',(row_doc->'data') || '{"visibility":"public"}'::jsonb,'expected_updated_at',row_doc->'expected_updated_at'));
      perform cms_private.publish_item('chapter',row_doc->>'id');
    end loop;
    for row_doc in select value from jsonb_array_elements(p_items) loop
      perform cms_private.check_public_refs('chapter',row_doc->>'id');
    end loop;
    update public.cms_releases set status='success' where id=report;
  exception when others then
    get stacked diagnostics message=message_text;
    insert into public.cms_releases(action,targets,status,actor,error,consent_confirmed)
      values('review',targets,'failed',auth.uid(),message,coalesce(p_consent,false)) returning id into report;
  end;
  perform set_config('cms.release_id','',true);
  return jsonb_strip_nulls(jsonb_build_object('ok',message is null,'release_id',report,'error',message));
end $$;

revoke all on function cms_private.album_is_live(text),cms_private.photo_is_visible(text,jsonb),
  cms_private.publish_item(text,text,boolean,text) from public,anon,authenticated,service_role;
revoke all on function public.cms_plan_home_release(jsonb),public.cms_publish_home(jsonb,jsonb,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.cms_plan_home_release(jsonb),public.cms_publish_home(jsonb,jsonb,boolean)
  to authenticated;
