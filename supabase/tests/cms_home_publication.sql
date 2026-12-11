-- Run on a local Supabase test project with a bound synthetic administrator. All rows roll back.
begin;
do $$ begin
  perform set_config('request.jwt.claim.sub',(select user_id::text from public.cms_admins limit 1),true);
end $$;

create function pg_temp.assert_home(condition boolean, description text) returns void language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %',description; end if;
end $$;

create function pg_temp.home_target(doc jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('kind','chapter','id','future','data',doc,
    'expected_updated_at',(select updated_at from public.cms_items where kind='chapter' and id='future')));
$$;

create function pg_temp.home_promote(p_id text,p_scope text) returns jsonb language sql as $$
  select jsonb_build_object('id',p_id,'scope',p_scope,
    'expected_updated_at',(select updated_at from public.cms_items where kind='photo' and id=p_id));
$$;

do $$
declare
  home_key uuid:='297731e9-d665-4657-9f5f-1c9947f93080';
  catalog_key uuid:='60b3dc03-20aa-4f1a-9fea-e62c2840b780';
  broken_key uuid:='bd6bf77c-8ed8-46b4-86bc-c3fed5a081b8';
  private_key uuid:='baa249c2-9aa0-4463-8ce2-12ae6d7cf252';
  home_id text:='qa-unified-home-photo';
  catalog_id text:='qa-unified-catalog-photo';
  broken_id text:='qa-unified-broken-photo';
  private_id text:='qa-unified-private-photo';
  target jsonb; selections jsonb; result jsonb; plan jsonb; live_version text; main_release bigint;
  previous_chapter jsonb;
begin
  perform pg_temp.assert_home(public.cms_is_admin(),'bound synthetic administrator');
  perform pg_temp.assert_home(not has_function_privilege('anon','public.cms_publish_home(jsonb,jsonb,boolean)','execute')
    and not has_function_privilege('anon','public.cms_plan_home_release(jsonb)','execute'),'anonymous cannot execute review or release');
  perform public.cms_save_items((
    select jsonb_agg(jsonb_build_object('kind','photo','id',v.id,'media_key',v.media_key,'checksum',md5(v.id)||md5(v.id),
       'data',jsonb_build_object('title',v.id,'width',800,'height',600,'takenAt',v.taken_at,'downloadAllowed',true) ||
       case when v.id=private_id then '{"visibility":"private"}'::jsonb else '{}'::jsonb end))
    from (values (home_id,home_key,'2093-06-01'),(catalog_id,catalog_key,'2093-06-02'),
      (broken_id,broken_key,'2093-06-03'),(private_id,private_key,'2093-06-04')) v(id,media_key,taken_at)
  ));
  insert into storage.objects(bucket_id,name)
    select 'cms-media', asset_id::text||'/'||derivative||'.webp'
    from unnest(array[home_key,catalog_key,private_key]) asset_id
    cross join unnest(array['display','medium','thumb','focus','ambient']) derivative;
  select to_jsonb(l) into previous_chapter from cms_private.live l where l.kind='chapter' and l.id='future';

  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id,'echoId',private_id));
  plan:=public.cms_plan_home_release(target);
  perform pg_temp.assert_home((select p->>'status' from jsonb_array_elements(plan->'photos') p where p->>'id'=private_id)='private','explicit privacy blocks promotion');
  result:=public.cms_publish_home(target,jsonb_build_array(pg_temp.home_promote(home_id,'home'),
    pg_temp.home_promote(private_id,'home')),true);
  perform pg_temp.assert_home(result->>'ok'='false' and not public.cms_media_is_live(private_key),'explicitly private media remains withheld');

  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id,'echoId',catalog_id,'backgroundId',broken_id));
  selections:=jsonb_build_array(pg_temp.home_promote(home_id,'home'),pg_temp.home_promote(catalog_id,'catalog'),
    pg_temp.home_promote(broken_id,'home'));
  result:=public.cms_publish_home(target,selections,false);
  perform pg_temp.assert_home(result->>'ok'='false','consent is mandatory');
  result:=public.cms_publish_home(target,selections,true);
  perform pg_temp.assert_home(result->>'ok'='false'
    and (select to_jsonb(l) from cms_private.live l where l.kind='chapter' and l.id='future') is not distinct from previous_chapter
    and not public.cms_media_is_live(home_key) and not public.cms_media_is_live(catalog_key)
    and not cms_private.album_is_live('2093-06-02'),'missing third asset preserves the earlier chapter and rolls back both photos and date album');

  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id,'echoId',catalog_id));
  selections:=jsonb_build_array(pg_temp.home_promote(home_id,'home'),pg_temp.home_promote(catalog_id,'catalog'));
  result:=public.cms_publish_home(target,selections,true);
  perform pg_temp.assert_home(result->>'ok'='true','home and catalog media are published atomically');
  main_release:=(result->>'release_id')::bigint;
  perform pg_temp.assert_home(
    (select count(*) from cms_private.release_changes where release_id=main_release and kind='photo')=2
    and public.cms_media_is_live(home_key) and not public.cms_media_is_live(home_key,true)
    and public.cms_media_is_live(catalog_key,true)
    and not cms_private.album_is_live('2093-06-01') and cms_private.album_is_live('2093-06-02'),
    'home scope is not downloadable and never publishes its date album');
  perform pg_temp.assert_home((select data->'homeOnly' from public.cms_live_items() where id=home_id)='true'::jsonb,'server projection receives home scope');
  result:=public.cms_publish_reviewed(jsonb_build_array(
    jsonb_build_object('kind','settings','id','page-updates','expected_updated_at',
      (select updated_at from public.cms_items where kind='settings' and id='page-updates'),
      'data',jsonb_build_object('coverId',home_id,'visibility','public'))),true);
  perform pg_temp.assert_home(result->>'ok'='false','home-only photo cannot become a public page cover');

  result:=public.cms_rollback(main_release);
  perform pg_temp.assert_home(result->>'ok'='true'
    and (select to_jsonb(l) from cms_private.live l where l.kind='chapter' and l.id='future') is not distinct from previous_chapter
    and not public.cms_media_is_live(home_key) and not public.cms_media_is_live(catalog_key),
    'release rollback restores the original chapter and withdraws both newly released photos');

  -- Republish the home-only asset, then edit a working draft and explicitly reuse the prior live version.
  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id));
  result:=public.cms_publish_home(target,jsonb_build_array(pg_temp.home_promote(home_id,'home')),true);
  perform pg_temp.assert_home(result->>'ok'='true','home photo can be reauthorized after rollback');
  perform public.cms_patch_items('photo',array[home_id],'{"title":"尚未公开的新草稿"}');
  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id,'title','仅修改首页布局'));
  plan:=public.cms_plan_home_release(target);
  perform pg_temp.assert_home(plan->'photos'->0->>'status'='live' and plan->'photos'->0->>'hasDraft'='true',
    'legitimate pending drafts do not block reuse of the currently public version');
  live_version:=plan->'photos'->0->>'liveVersion';
  selections:=jsonb_build_array(jsonb_build_object('id',home_id,'reuse_live_version',live_version));
  result:=public.cms_publish_home(target,selections,true);
  perform pg_temp.assert_home(result->>'ok'='true'
    and (select data->>'title' from public.cms_live_items() where id=home_id)=home_id,
    'reuse keeps prior approved public photo and does not copy unpublished metadata');
  result:=public.cms_publish_home(pg_temp.home_target(jsonb_build_object('imageId',home_id)),
    jsonb_build_array(pg_temp.home_promote(home_id,'home')),true);
  perform pg_temp.assert_home(result->>'ok'='true'
    and (select data->>'title' from public.cms_live_items() where id=home_id)='尚未公开的新草稿',
    'optional authorization promotes the exact newer work version');
  result:=public.cms_publish_home(pg_temp.home_target(jsonb_build_object('imageId',home_id)),selections,true);
  perform pg_temp.assert_home(result->>'ok'='false','a stale public version cannot be reused after another release');

  -- Updating a legacy working record without the scope marker cannot broaden a live home-only photo.
  perform public.cms_save_items((select jsonb_build_array(jsonb_build_object('kind','photo','id',id,'data',data-'homeOnly',
    'expected_updated_at',updated_at)) from public.cms_items where kind='photo' and id=home_id));
  result:=public.cms_change('publish',jsonb_build_array(jsonb_build_object('kind','photo','id',home_id)),true);
  perform pg_temp.assert_home(result->>'ok'='true' and not cms_private.album_is_live('2093-06-01')
    and not public.cms_media_is_live(home_key,true),'ordinary republication cannot broaden home-only scope');

  result:=public.cms_publish_home(pg_temp.home_target(jsonb_build_object('imageId',home_id)),
    jsonb_build_array(pg_temp.home_promote(home_id,'catalog')),true);
  perform pg_temp.assert_home(result->>'ok'='true' and cms_private.album_is_live('2093-06-01')
    and public.cms_media_is_live(home_key,true),'explicit scope selection can broaden an eligible photo to catalog');
  result:=public.cms_rollback((result->>'release_id')::bigint);
  perform pg_temp.assert_home(result->>'ok'='true' and not cms_private.album_is_live('2093-06-01')
    and public.cms_media_is_live(home_key) and not public.cms_media_is_live(home_key,true),
    'scope change rollback restores independently authorized home-only release and removes auto date album');

  result:=public.cms_change('unpublish',jsonb_build_array(jsonb_build_object('kind','album','id','2093-06-01')));
  perform pg_temp.assert_home(result->>'ok'='true' and public.cms_media_is_live(home_key),'home-only media does not depend on date album authorization');
  result:=public.cms_publish_home(pg_temp.home_target('{"title":"移除最后一处首页引用"}'),'[]',true);
  perform pg_temp.assert_home(result->>'ok'='true' and not public.cms_media_is_live(home_key)
    and not exists(select 1 from public.cms_live_items() where id=home_id),
    'last chapter reference revokes anonymous projection and media');
  target:=pg_temp.home_target(jsonb_build_object('imageId',home_id));
  plan:=public.cms_plan_home_release(target);
  perform pg_temp.assert_home(plan->'photos'->0->>'status'='needs_publish'
    and plan->'photos'->0->>'canPublishCatalog'='false','dormant photo requires approval again and excludes revoked date album');
  result:=public.cms_publish_home(target,jsonb_build_array(pg_temp.home_promote(home_id,'home')),true);
  perform pg_temp.assert_home(result->>'ok'='true' and public.cms_media_is_live(home_key),'same photo can be confirmed again without reopening date album');
  result:=public.cms_change('unpublish',jsonb_build_array(jsonb_build_object('kind','photo','id',home_id)));
  perform pg_temp.assert_home(result->>'ok'='true' and not public.cms_media_is_live(home_key)
    and not exists(select 1 from public.cms_live_items() where id=home_id),
    'direct photo withdrawal closes authorization despite remaining chapter reference');
end $$;
rollback;
