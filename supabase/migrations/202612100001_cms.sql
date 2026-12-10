-- The browser receives a publishable key. All write operations re-check auth.uid().
create schema if not exists cms_private;
revoke all on schema cms_private from public, anon, authenticated;

create table public.cms_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  singleton boolean not null default true unique check (singleton)
);
create table public.cms_items (
  kind text not null check (kind in ('photo','album','child','chapter','settings')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  status text not null default 'draft' check (status in ('draft','published')),
  consented boolean not null default false,
  media_key uuid,
  checksum text check (checksum ~ '^[0-9a-f]{64}$'),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revoked_at timestamptz,
  primary key(kind,id),
  check (kind = 'photo' or (media_key is null and checksum is null)),
  check (kind <> 'photo' or (media_key is not null and checksum is not null))
);
create unique index cms_photo_checksum on public.cms_items(checksum) where kind = 'photo';
create index cms_items_listing on public.cms_items(kind,deleted_at,updated_at desc,id);
-- Immutable object keys cannot be reused by a different photo, even after replacement.
create table cms_private.asset_owners (media_key uuid primary key, photo_id text not null, checksum text not null);
create table cms_private.live (
  kind text not null, id text not null, data jsonb not null, media_key uuid,
  published_at timestamptz not null,
  primary key(kind,id), foreign key(kind,id) references public.cms_items(kind,id)
);
create unique index live_photo_key on cms_private.live(media_key) where kind='photo';
create table public.cms_releases (
  id bigint generated always as identity primary key,
  action text not null, targets jsonb not null, status text not null,
  created_at timestamptz not null default clock_timestamp(),
  actor uuid, error text, rollback_of bigint references public.cms_releases(id),
  consent_confirmed boolean not null default false
);
create table cms_private.release_changes (
  release_id bigint not null references public.cms_releases(id), kind text not null, id text not null,
  previous jsonb, result jsonb, primary key(release_id,kind,id)
);

create function public.cms_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.cms_admins a where a.user_id = (select auth.uid()));
$$;
create function cms_private.require_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.cms_is_admin() then raise exception '仅管理员可以操作摄影档案' using errcode='42501'; end if;
  -- The single writer serializes publication, draft withdrawal and version rollback.
  perform pg_advisory_xact_lock(671534209);
end $$;

alter table public.cms_admins enable row level security;
alter table public.cms_items enable row level security;
alter table public.cms_releases enable row level security;
revoke all on public.cms_admins,public.cms_items,public.cms_releases from public,anon,authenticated;
grant select on public.cms_items,public.cms_releases to authenticated;
create policy cms_admin_reads_records on public.cms_items for select to authenticated using ((select public.cms_is_admin()));
create policy cms_admin_reads_releases on public.cms_releases for select to authenticated using ((select public.cms_is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('cms-media','cms-media',false,20971520,array['image/webp'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy cms_read_private_photos on storage.objects for select to authenticated
using (bucket_id='cms-media' and (select public.cms_is_admin()));
create policy cms_insert_private_derivatives on storage.objects for insert to authenticated
with check (bucket_id='cms-media' and (select public.cms_is_admin()) and
 name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(display|medium|thumb|focus|ambient)\.webp$');

create function cms_private.log_change() returns trigger
language plpgsql set search_path='' as $$
declare report_id bigint := nullif(current_setting('cms.release_id',true),'')::bigint;
begin
  if report_id is not null then
    insert into cms_private.release_changes(release_id,kind,id,previous,result)
    values (report_id,coalesce(new.kind,old.kind),coalesce(new.id,old.id),
      case when tg_op <> 'INSERT' then to_jsonb(old) end,
      case when tg_op <> 'DELETE' then to_jsonb(new) end)
    on conflict(release_id,kind,id) do update set result=excluded.result;
  end if;
  return null;
end $$;
create trigger cms_capture_change after insert or update or delete on cms_private.live
 for each row execute function cms_private.log_change();

create function cms_private.withdraw(p_kind text,p_id text) returns void
language plpgsql set search_path='' as $$
begin
  -- Archive consent can cover captions and the image itself. Withdraw related live media too.
  if p_kind in ('album','child') then
    with removed as (
      delete from cms_private.live l where l.kind='photo' and (
        (p_kind='album' and l.data->>'albumId'=p_id) or
        (p_kind='child' and ((l.data->'subjectIds') ? p_id or l.data->>'creatorId'=p_id or
          (l.data->>'photographerType'='child' and l.data->>'photographerId'=p_id))))
      returning id
    ) update public.cms_items i set consented=false,status='draft',published_at=null,revoked_at=clock_timestamp(),updated_at=clock_timestamp()
      from removed where i.kind='photo' and i.id=removed.id;
  end if;
  delete from cms_private.live where kind=p_kind and id=p_id;
  update public.cms_items set status='draft',consented=false,published_at=null,revoked_at=clock_timestamp(),updated_at=clock_timestamp()
    where kind=p_kind and id=p_id;
end $$;

create function cms_private.save_item(item jsonb) returns void
language plpgsql set search_path='' as $$
declare
  k text := item->>'kind'; key text := item->>'id'; doc jsonb := item->'data';
  existing public.cms_items%rowtype; media uuid; digest text; shot_date text; target text; retained jsonb; old_entries jsonb;
begin
  if jsonb_typeof(doc) is distinct from 'object' or key is null or k is null then raise exception '档案记录格式无效'; end if;
  select * into existing from public.cms_items where kind=k and id=key;
  if existing.deleted_at is not null then raise exception '请先从回收站恢复记录'; end if;
  if item ? 'expected_updated_at' and existing.updated_at is distinct from (item->>'expected_updated_at')::timestamptz then
    raise exception '该记录已发生变化，请刷新后再保存' using errcode='40001';
  end if;
  if k='photo' then
    shot_date := doc->>'takenAt';
    if shot_date is null or shot_date !~ '^\d{4}-\d{2}-\d{2}$' or to_char(shot_date::date,'YYYY-MM-DD')<>shot_date then raise exception '拍摄日期无效'; end if;
    if coalesce(doc->>'photographerType','teacher') not in ('teacher','child') or coalesce((doc->>'width')::int,0)<1 or coalesce((doc->>'height')::int,0)<1 then raise exception '摄影来源或图片尺寸无效'; end if;
    media := coalesce((item->>'media_key')::uuid,existing.media_key);
    digest := coalesce(item->>'checksum',existing.checksum);
    if media is null or digest is null or digest !~ '^[0-9a-f]{64}$' then raise exception '缺少媒体版本或文件校验值'; end if;
    if exists(select 1 from cms_private.asset_owners where media_key=media and (photo_id<>key or checksum<>digest)) then raise exception '媒体版本已被使用'; end if;
    insert into cms_private.asset_owners values(media,key,digest) on conflict(media_key) do nothing;
    doc := doc || jsonb_build_object('albumId',shot_date,'width',(doc->>'width')::int,'height',(doc->>'height')::int,'photographerType',coalesce(doc->>'photographerType','teacher'));
    if jsonb_typeof(coalesce(doc->'subjectIds','[]'::jsonb)) <> 'array' then raise exception '出镜人物格式无效'; end if;
    for target in select jsonb_array_elements_text(coalesce(doc->'subjectIds','[]'::jsonb))
      union select nullif(doc->>'creatorId','') union select nullif(doc->>'photographerId','') where doc->>'photographerType'='child'
    loop
      if target is not null and not exists(select 1 from public.cms_items where kind='child' and id=target and deleted_at is null) then raise exception '关联的成长档案不存在或已删除'; end if;
    end loop;
    insert into public.cms_items(kind,id,data) values('album',shot_date,jsonb_build_object('date',shot_date,'title',shot_date)) on conflict do nothing;
  elsif k='child' and existing.id is null and not (doc ? 'visibility') then
    doc := doc || jsonb_build_object('visibility','private');
  elsif k='album' then
    if key !~ '^\d{4}-\d{2}-\d{2}$' or to_char(key::date,'YYYY-MM-DD')<>key then raise exception '日期相册标识无效'; end if;
    doc := doc || jsonb_build_object('date',key);
  end if;
  -- Public status, consent and media references belong to the server, not arbitrary JSON.
  doc := doc - array['id','publishedAt','updatedAt','src','thumbSrc','focusSrc','ambientSrc','originalSrc','srcSet','video'];
  insert into public.cms_items(kind,id,data,media_key,checksum) values(k,key,doc,media,digest)
  on conflict(kind,id) do update set data=excluded.data,media_key=excluded.media_key,checksum=excluded.checksum,status='draft',updated_at=clock_timestamp();
  if not coalesce(existing.consented,false) then return; end if;
  if (item ? 'consented' and not coalesce((item->>'consented')::boolean,false)) or doc->>'visibility'='private'
     or (k='child' and (doc->'searchable') is distinct from 'true'::jsonb) then
    perform cms_private.withdraw(k,key);
  elsif k='child' then
    -- An unpublished edit can only remove public material. Added or changed text requires a fresh release.
    select data->'entries' into old_entries from cms_private.live where kind=k and id=key;
    select coalesce(jsonb_agg(e order by n),'[]') into retained from jsonb_array_elements(old_entries) with ordinality as old(e,n)
    where exists(select 1 from jsonb_array_elements(coalesce(doc->'entries','[]'::jsonb)) as candidate
      where candidate->>'visibility'='public' and candidate->>'text'=e->>'text' and candidate->>'date'=e->>'date'
      and (candidate->>'publishedAt') is not distinct from (e->>'publishedAt'));
    if retained is distinct from old_entries then
      update cms_private.live set data=jsonb_set(data,'{entries}',retained) where kind=k and id=key;
      update public.cms_items set revoked_at=clock_timestamp() where kind=k and id=key;
    end if;
  end if;
end $$;

create function public.cms_save_items(p_items jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>1000 then raise exception '每批最多保存 1000 项'; end if;
  for item in select value from jsonb_array_elements(p_items) order by case value->>'kind' when 'child' then 0 when 'album' then 1 else 2 end loop
    perform cms_private.save_item(item);
  end loop;
  return jsonb_array_length(p_items);
end $$;

create function public.cms_patch_items(p_kind text,p_ids text[],p_patch jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare key text; existing public.cms_items%rowtype;
begin
  perform cms_private.require_admin();
  if jsonb_typeof(p_patch) is distinct from 'object' or cardinality(p_ids)>1000 then raise exception '批量修改参数无效'; end if;
  foreach key in array p_ids loop
    select * into strict existing from public.cms_items where kind=p_kind and id=key and deleted_at is null;
    perform cms_private.save_item(jsonb_build_object('kind',p_kind,'id',key,'data',existing.data || p_patch));
  end loop;
  return cardinality(p_ids);
end $$;

create function cms_private.assert_media(p_key uuid) returns void
language plpgsql set search_path='' as $$
begin
  if (select count(*) from storage.objects o where o.bucket_id='cms-media' and
    o.name in (select p_key::text || '/' || variant || '.webp'
               from unnest(array['display','medium','thumb','focus','ambient']) as variant)) <> 5 then
    raise exception '照片的五种派生文件尚未上传完整';
  end if;
end $$;

create function cms_private.publish_item(p_kind text,p_id text,p_auto_album boolean default false) returns void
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
    if not exists(select 1 from cms_private.live where kind='album' and id=doc->>'albumId') then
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
    data=case when p_auto_album then data else data || jsonb_build_object('visibility','public') end,
    status=case when p_auto_album and (data-array['date','title','visibility'] <> '{}'::jsonb or data->>'title'<>p_id)
      then 'draft' else 'published' end
    where kind=p_kind and id=p_id;
end $$;

-- Validate a whole release once, allowing same-batch covers and their photos to cross-reference each other.
create function cms_private.check_public_refs(p_kind text,p_id text) returns void
language plpgsql set search_path='' as $$
declare doc jsonb; key text;
begin
  select data into doc from cms_private.live where kind=p_kind and id=p_id;
  if p_kind in ('album','child','chapter','settings') then
    for key in select v from (values
      (case when p_kind in ('album','child') then doc->>'coverId' end),
      (case when p_kind='chapter' then doc->>'imageId' end),
      (case when p_kind='chapter' then doc->>'echoId' end),
      (case when p_kind='chapter' then doc->>'foregroundId' end),
      (case when p_kind='settings' then doc->>'futurePhotoId' end)) as refs(v)
    loop
      if nullif(key,'') is not null and not exists(select 1 from cms_private.live where kind='photo' and id=key) then
        raise exception '封面或章节关联的照片尚未公开，请连同该照片发布';
      end if;
    end loop;
  end if;
end $$;

create function public.cms_change(p_action text,p_targets jsonb,p_consent boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare report bigint; target jsonb; k text; key text; msg text;
begin
  perform cms_private.require_admin();
  if p_action not in ('publish','unpublish','trash','restore') or p_action is null then raise exception '未知的档案操作'; end if;
  if jsonb_typeof(p_targets) is distinct from 'array' or jsonb_array_length(p_targets) not between 1 and 1000 then raise exception '每批可操作 1 至 1000 项'; end if;
  insert into public.cms_releases(action,targets,status,actor,consent_confirmed)
    values(p_action,p_targets,'pending',auth.uid(),coalesce(p_consent,false)) returning id into report;
  begin
    perform set_config('cms.release_id',report::text,true);
    if p_action='publish' and p_consent is not true then raise exception '公开前必须明确确认已取得所需授权'; end if;
    for target in select distinct value from jsonb_array_elements(p_targets) loop
      if not exists(select 1 from public.cms_items where kind=target->>'kind' and id=target->>'id') then raise exception '找不到所选档案'; end if;
      if target ? 'expected_updated_at' and (select updated_at from public.cms_items where kind=target->>'kind' and id=target->>'id')
         is distinct from (target->>'expected_updated_at')::timestamptz then raise exception '该档案已被修改，请刷新后重新审核'; end if;
    end loop;
    for target in select v from (select distinct value as v from jsonb_array_elements(p_targets)) as t
      order by case v->>'kind' when 'album' then 0 when 'child' then 1 when 'photo' then 2 else 3 end loop
      k := target->>'kind'; key := target->>'id';
      case p_action
        when 'publish' then perform cms_private.publish_item(k,key);
        when 'unpublish' then perform cms_private.withdraw(k,key);
        when 'trash' then
          perform cms_private.withdraw(k,key);
          update public.cms_items set deleted_at=clock_timestamp(),updated_at=clock_timestamp() where kind=k and id=key;
        when 'restore' then
          update public.cms_items set deleted_at=null,updated_at=clock_timestamp() where kind=k and id=key and deleted_at is not null;
      end case;
    end loop;
    if p_action='publish' then
      for target in select value from jsonb_array_elements(p_targets) loop
        perform cms_private.check_public_refs(target->>'kind',target->>'id');
      end loop;
    end if;
    update public.cms_releases set status='success' where id=report;
  exception when others then
    get stacked diagnostics msg = message_text;
    update public.cms_releases set status='failed',error=msg where id=report;
  end;
  perform set_config('cms.release_id','',true);
  return jsonb_strip_nulls(jsonb_build_object('ok',msg is null,'release_id',report,'error',msg));
end $$;

create function public.cms_rollback(p_release_id bigint) returns jsonb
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
        if exists(select 1 from public.cms_items a where a.kind='album' and a.id=change.previous->'data'->>'albumId'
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
          ((change.kind='album' and l.data->>'albumId'=change.id) or
           (change.kind='child' and ((l.data->'subjectIds') ? change.id or l.data->>'creatorId'=change.id or
              (l.data->>'photographerType'='child' and l.data->>'photographerId'=change.id))))
          and not exists(select 1 from cms_private.release_changes c where c.release_id=p_release_id and c.kind='photo' and c.id=l.id and c.previous is null)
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
        update public.cms_items set status='draft',published_at=snapshot.published_at,updated_at=clock_timestamp() where kind=change.kind and id=change.id;
      end if;
    end loop;
    for change in select * from cms_private.release_changes where release_id=p_release_id and previous is not null loop
      perform cms_private.check_public_refs(change.kind,change.id);
      if change.kind='photo' and not exists(select 1 from cms_private.live where kind='album' and id=change.previous->'data'->>'albumId')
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

create function public.cms_retry(p_release_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare attempt public.cms_releases%rowtype; target jsonb;
begin
  perform cms_private.require_admin();
  select * into strict attempt from public.cms_releases where id=p_release_id and status='failed';
  if attempt.action='rollback' then return public.cms_rollback(attempt.rollback_of); end if;
  -- Retrying an old validation failure cannot silently grant consent to content edited since.
  if attempt.action='publish' then
    for target in select value from jsonb_array_elements(attempt.targets) loop
      if exists(select 1 from public.cms_items where kind=target->>'kind' and id=target->>'id' and updated_at>attempt.created_at)
        then raise exception '内容已更改，请重新审核并确认发布'; end if;
      if target->>'kind'='photo' and exists(
        select 1 from public.cms_items p join public.cms_items related on
          ((related.kind='album' and related.id=p.data->>'albumId') or
           (related.kind='child' and ((p.data->'subjectIds') ? related.id or related.id=p.data->>'creatorId' or
            (p.data->>'photographerType'='child' and related.id=p.data->>'photographerId'))))
        where p.kind='photo' and p.id=target->>'id' and related.revoked_at >= attempt.created_at)
        then raise exception '关联档案的授权已变更，请重新审核并确认发布'; end if;
    end loop;
  end if;
  return public.cms_change(attempt.action,attempt.targets,attempt.consent_confirmed);
end $$;

create function public.cms_live_items() returns table(kind text,id text,data jsonb,media_key uuid,published_at timestamptz)
language sql stable security definer set search_path='' as $$
  select l.kind,l.id,l.data,l.media_key,l.published_at from cms_private.live l join public.cms_items i using(kind,id)
  where i.consented and i.deleted_at is null and (l.kind<>'photo' or exists(
    select 1 from cms_private.live a join public.cms_items ai using(kind,id)
    where a.kind='album' and a.id=l.data->>'albumId' and ai.consented and ai.deleted_at is null));
$$;
create function public.cms_live_catalog() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(l) order by l.kind,l.id),'[]'::jsonb) from public.cms_live_items() l;
$$;
create function public.cms_media_is_live(p_media_key uuid,p_download boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from cms_private.live l join public.cms_items i using(kind,id)
    join cms_private.live a on a.kind='album' and a.id=l.data->>'albumId'
    join public.cms_items ai on ai.kind='album' and ai.id=a.id
    where l.kind='photo' and l.media_key=p_media_key and i.consented and i.deleted_at is null
    and ai.consented and ai.deleted_at is null and (p_download is false or l.data->'downloadAllowed'='true'::jsonb));
$$;

create function public.cms_backup() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  perform cms_private.require_admin();
  return jsonb_build_object('version',1,'created_at',clock_timestamp(),'items',(
    select coalesce(jsonb_agg(to_jsonb(i) order by i.kind,i.id),'[]') from public.cms_items i));
end $$;
create function public.cms_restore_backup(p_backup jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb; items jsonb := p_backup->'items'; restored int;
begin
  perform cms_private.require_admin();
  if p_backup->>'version' is distinct from '1' or jsonb_typeof(items) is distinct from 'array' then raise exception '备份版本或内容格式无效'; end if;
  restored := jsonb_array_length(items);
  if exists(select 1 from jsonb_array_elements(items) as e group by e->>'kind',e->>'id' having count(*)>1) then raise exception '备份包含重复档案'; end if;
  -- Revoke first, then save all working copies, then reapply trash. This order also restores archived associations.
  for item in select value from jsonb_array_elements(items) loop
    perform cms_private.withdraw(item->>'kind',item->>'id');
    update public.cms_items set deleted_at=null where kind=item->>'kind' and id=item->>'id';
  end loop;
  for item in select value from jsonb_array_elements(items) order by case value->>'kind' when 'child' then 0 when 'album' then 1 else 2 end loop
    perform cms_private.save_item((item - 'expected_updated_at') || jsonb_build_object(
      'data',(item->'data') || jsonb_build_object('visibility','private'),'consented',false));
  end loop;
  for item in select value from jsonb_array_elements(items) loop
    update public.cms_items set deleted_at=(item->>'deleted_at')::timestamptz,revoked_at=clock_timestamp(),status='draft',consented=false,published_at=null
      where kind=item->>'kind' and id=item->>'id';
  end loop;
  return restored;
end $$;

revoke all on all functions in schema cms_private from public,anon,authenticated,service_role;
revoke all on all tables in schema cms_private from public,anon,authenticated,service_role;
do $$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='public' and left(p.proname,4)='cms_' loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',fn);
  end loop;
end $$;
grant execute on function public.cms_is_admin(),public.cms_save_items(jsonb),public.cms_patch_items(text,text[],jsonb),
  public.cms_change(text,jsonb,boolean),public.cms_rollback(bigint),public.cms_retry(bigint),public.cms_backup(),public.cms_restore_backup(jsonb) to authenticated;
grant execute on function public.cms_live_items(),public.cms_live_catalog(),public.cms_media_is_live(uuid,boolean) to service_role;
