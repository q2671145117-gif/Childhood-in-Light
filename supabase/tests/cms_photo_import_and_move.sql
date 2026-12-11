-- Run against an isolated Supabase database with a synthetic administrator.
begin;

create function pg_temp.assert_photo(condition boolean, description text) returns void language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %',description; end if;
end $$;

create function pg_temp.photo_target(photo_id text, patch jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id',photo_id,'kind','photo','expected_updated_at',
    (select updated_at from public.cms_items where kind='photo' and id=photo_id),'changes',patch);
$$;

create function pg_temp.photo_files(media uuid) returns void language sql as $$
  insert into storage.objects(bucket_id,name)
  select 'cms-media',media::text || '/' || variant || '.webp'
  from unnest(array['display','medium','thumb','focus','ambient']) as variant;
$$;

create function pg_temp.create_photo(photo_id text, digest text, doc jsonb) returns uuid language plpgsql as $$
declare media uuid := (public.cms_claim_photo_import(digest)->>'media_key')::uuid;
begin
  perform pg_temp.photo_files(media);
  perform public.cms_save_items(jsonb_build_array(jsonb_build_object('kind','photo','id',photo_id,
    'data','{"takenAt":"2097-11-01","width":740,"height":490,"photographerType":"teacher","title":"示例影像"}'::jsonb || doc,
    'media_key',media,'checksum',digest)));
  return media;
end $$;

do $$
declare
  administrator text := (select user_id::text from public.cms_admins limit 1);
  first text := 'v335-test-public';
  second text := 'v335-test-private';
  third text := 'v335-test-missing';
  first_hash text := md5(first)||md5(first);
  second_hash text := md5(second)||md5(second);
  third_hash text := md5(third)||md5(third);
  replaced_hash text := md5('v335-test-replacement')||md5('v335-test-replacement');
  first_key uuid;
  second_key uuid;
  third_key uuid;
  new_media uuid;
  first_live cms_private.live%rowtype;
  work_data jsonb;
  saved_stamp timestamptz;
  revoked_stamp timestamptz;
  response jsonb;
  claim jsonb;
  target jsonb;
begin
  perform pg_temp.assert_photo(administrator is not null,'synthetic administrator');
  perform pg_temp.assert_photo(not has_function_privilege('anon','public.cms_photo_match(text)','EXECUTE')
    and not has_function_privilege('anon','public.cms_claim_photo_import(text)','EXECUTE')
    and not has_function_privilege('anon','public.cms_move_photos(jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.cms_restore_photos(jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.cms_publish_upload(jsonb,boolean)','EXECUTE'),
    'anonymous credentials cannot call admin RPCs');
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  begin
    perform public.cms_photo_match(first_hash);
    raise exception 'non-admin read did not fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_claim_photo_import(first_hash);
    raise exception 'non-admin reservation did not fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_move_photos('[]');
    raise exception 'non-admin move did not fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_restore_photos('[]');
    raise exception 'non-admin restore did not fail';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.cms_publish_upload('[]',true);
    raise exception 'non-admin upload publication did not fail';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',administrator,true);

  perform pg_temp.assert_photo(public.cms_photo_match(first_hash) is null,'read-only unknown digest');
  perform pg_temp.assert_photo(not exists(select 1 from cms_private.photo_import_claims where checksum=first_hash),'lookup never reserves a key');
  claim := public.cms_claim_photo_import(first_hash);
  perform pg_temp.assert_photo(claim->>'media_key'=public.cms_claim_photo_import(first_hash)->>'media_key','stable reservation');
  perform public.cms_save_items('[
    {"kind":"child","id":"v335-test-author","data":{"name":"假想示例作者","visibility":"public","searchable":true}},
    {"kind":"child","id":"v335-test-author-private","data":{"name":"假想私密档案","visibility":"private"}}]');
  response := public.cms_change('publish','[{"kind":"child","id":"v335-test-author"}]',true);
  perform pg_temp.assert_photo(response->'ok'='true','synthetic author profile publication');
  first_key := pg_temp.create_photo(first,first_hash,
    '{"title":"原来的正式标题","story":"原有说明","visibility":"public","photographerId":"teacher-a","photographerLabel":"示例老师",
      "subjectIds":["v335-test-author"],"creatorId":"v335-test-author","downloadAllowed":true}');
  second_key := pg_temp.create_photo(second,second_hash,'{"visibility":"private","title":"私密样片"}');
  third_key := pg_temp.create_photo(third,third_hash,
    '{"visibility":"public","title":"从未发布的照片","subjectIds":["v335-test-author"]}');
  perform pg_temp.assert_photo(first_key::text=claim->>'media_key','saved photo registered the reserved media key');
  response := public.cms_photo_match(first_hash);
  perform pg_temp.assert_photo(response->>'state'='draft' and response->'media_ready'='true'
    and response->'has_publication_history'='false','exact new draft metadata');

  response := public.cms_publish_upload(jsonb_build_array(pg_temp.photo_target(first)),true);
  perform pg_temp.assert_photo(response->'ok'='true','consented upload publication');
  select * into first_live from cms_private.live where kind='photo' and id=first;
  perform pg_temp.assert_photo(public.cms_photo_match(first_hash)->>'state'='published'
    and public.cms_photo_match(first_hash)->'live_media_matches'='true','match same public key');
  select data into work_data from public.cms_items where kind='photo' and id=first;
  perform public.cms_save_items(jsonb_build_array(jsonb_build_object('kind','photo','id',first,
    'data',work_data || '{"title":"还未发布的编辑","takenAt":"2097-11-04"}'::jsonb)));
  response := public.cms_move_photos(jsonb_build_array(
    pg_temp.photo_target(first,'{"photographerType":"child","theme":"变化后的主题","activity":"树影展览"}'),
    pg_temp.photo_target(second,'{"takenAt":"2097-11-02","teacherGroup":"activity"}')
  ));
  perform pg_temp.assert_photo(response->'ok'='true' and response->>'moved'='2' and response->>'published'='1','mixed draft and published metadata-only move');
  perform pg_temp.assert_photo((select visibility.data->>'title'='原来的正式标题'
    and visibility.data->>'takenAt'='2097-11-01' and visibility.data->>'photographerType'='child'
    and visibility.data->>'theme'='变化后的主题' and visibility.data->>'activity'='树影展览'
    and not (visibility.data ?| array['photographerLabel','photographerId'])
    and visibility.data->'subjectIds'=first_live.data->'subjectIds'
    and visibility.data->>'creatorId'=first_live.data->>'creatorId'
    and visibility.published_at=first_live.published_at and visibility.media_key=first_key
    from cms_private.live visibility where kind='photo' and id=first),'public caption, date, asset, timestamp and other roles are preserved');
  perform pg_temp.assert_photo((select data->>'title'='还未发布的编辑' and data->>'takenAt'='2097-11-04'
    and not (data ?| array['photographerLabel','photographerId']) and status='draft'
    from public.cms_items where kind='photo' and id=first),'pending work retains only its own caption and date');
  perform pg_temp.assert_photo((select data->>'visibility'='private' and data->>'albumId'='2097-11-02'
    and not consented and media_key=second_key and checksum=second_hash
    from public.cms_items where kind='photo' and id=second) and not cms_private.album_is_live('2097-11-02'),
    'moving private photo only creates a draft date album');

  target := pg_temp.photo_target(second,'{"theme":"应当回滚"}');
  response := public.cms_move_photos(jsonb_build_array(target,
    pg_temp.photo_target(first,'{"subjectIds":[],"downloadAllowed":false}')));
  perform pg_temp.assert_photo(response->'ok'='false' and not (select data ? 'theme' from public.cms_items where kind='photo' and id=second),
    'invalid field rolls back entire batch');
  response := public.cms_move_photos(jsonb_build_array(target,
    pg_temp.photo_target(first,'{"photographerId":"v335-test-author-private"}')));
  perform pg_temp.assert_photo(response->'ok'='false' and not (select data ? 'theme' from public.cms_items where kind='photo' and id=second),
    'private child author is never added to a public snapshot');
  response := public.cms_move_photos(jsonb_build_array(target,
    pg_temp.photo_target(first,'{"takenAt":"2097-02-30"}')));
  perform pg_temp.assert_photo(response->'ok'='false','invalid calendar date fails the whole batch');
  response := public.cms_move_photos(jsonb_build_array(
    pg_temp.photo_target(first,'{"takenAt":"2097-11-05","themes":["天空","日光"],"photographerId":"v335-test-author"}')
  ));
  perform pg_temp.assert_photo(response->'ok'='true' and cms_private.album_is_live('2097-11-05')
    and (select data->>'albumId'='2097-11-05' and data->'themes'='["天空","日光"]'::jsonb and media_key=first_key
      from cms_private.live where kind='photo' and id=first),'date moves reuse public media and create the correct date-only album');
  response := public.cms_rollback((response->>'release_id')::bigint);
  perform pg_temp.assert_photo(response->'ok'='true' and not cms_private.album_is_live('2097-11-05')
    and (select data->>'albumId'='2097-11-01' from cms_private.live where kind='photo' and id=first),
    'metadata release supports safe public rollback');
  response := public.cms_move_photos(jsonb_build_array(pg_temp.photo_target(first,'{"takenAt":"2097-11-05"}')));
  perform pg_temp.assert_photo(response->'ok'='false' and not cms_private.album_is_live('2097-11-05'),
    'previously withdrawn date cannot be re-exposed automatically');

  select updated_at into saved_stamp from public.cms_items where kind='photo' and id=first;
  select data into work_data from public.cms_items where kind='photo' and id=first;
  new_media := (public.cms_claim_photo_import(replaced_hash)->>'media_key')::uuid;
  perform pg_temp.photo_files(new_media);
  perform public.cms_save_items(jsonb_build_array(jsonb_build_object('kind','photo','id',first,'data',work_data,
    'media_key',new_media,'checksum',replaced_hash,'expected_updated_at',saved_stamp)));
  response := public.cms_photo_match(first_hash);
  perform pg_temp.assert_photo(response->'matched_live'='true' and response->'live_media_matches'='true'
    and response->'item'->>'id'=first and response->>'state'='published'
    and response->'placement'->>'title'='原来的正式标题' and response->'placement'->>'takenAt'='2097-11-01',
    'exact file on the published snapshot shows live placement even with a different draft file');
  response := public.cms_move_photos(jsonb_build_array(target,
    pg_temp.photo_target(first,'{"activity":"过期版本"}') || jsonb_build_object('expected_updated_at',saved_stamp)));
  perform pg_temp.assert_photo(response->'ok'='false' and not (select data ? 'theme' from public.cms_items where kind='photo' and id=second),
    'one stale stamp cannot produce a partial move');

  response := public.cms_change('unpublish',jsonb_build_array(pg_temp.photo_target(first)),false);
  perform pg_temp.assert_photo(response->'ok'='true' and public.cms_photo_match(replaced_hash)->>'state'='unpublished'
    and public.cms_photo_match(replaced_hash)->'has_publication_history'='true' and not public.cms_media_is_live(first_key,false),
    'withdrawn is distinct from a never-published draft');
  response := public.cms_change('trash',jsonb_build_array(pg_temp.photo_target(first),pg_temp.photo_target(third)),false);
  perform pg_temp.assert_photo(response->'ok'='true' and public.cms_photo_match(replaced_hash)->>'state'='trash'
    and public.cms_photo_match(third_hash)->'has_publication_history'='false','trash retains identity and prior publication only when real');
  select revoked_at into revoked_stamp from public.cms_items where kind='photo' and id=first;
  delete from storage.objects where bucket_id='cms-media' and name=third_key::text || '/thumb.webp';
  perform pg_temp.assert_photo(public.cms_photo_match(third_hash)->'media_ready'='false','lookup reports incomplete private derivatives');
  response := public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first),pg_temp.photo_target(third)));
  perform pg_temp.assert_photo(response->'ok'='false' and (select deleted_at is not null from public.cms_items where kind='photo' and id=first),
    'missing derivative fails atomic recovery of whole batch');
  insert into storage.objects(bucket_id,name) values('cms-media',third_key::text || '/thumb.webp');
  begin
    perform public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first),
      pg_temp.photo_target(third) || '{"subjectIds":["v335-test-author","v335-test-author"]}'));
    raise exception 'duplicated subject accepted';
  exception when raise_exception then
    if sqlerrm<>'出镜孩子不可重复选择' then raise; end if;
  end;
  begin
    perform public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first),
      pg_temp.photo_target(third) || '{"subjectIds":["v335-test-author-missing"]}'));
    raise exception 'absent subject accepted';
  exception when raise_exception then
    if sqlerrm<>'关联的出镜孩子成长档案不存在或已删除，请重新选择' then raise; end if;
  end;
  begin
    perform public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first),
      pg_temp.photo_target(third) || '{"subjectIds":null}'));
    raise exception 'invalid subject field accepted';
  exception when raise_exception then
    if sqlerrm<>'出镜孩子必须为成长档案标识列表' then raise; end if;
  end;
  perform pg_temp.assert_photo((select count(*)=2 from public.cms_items
    where kind='photo' and id in (first,third) and deleted_at is not null),'invalid subjects cannot partially restore a batch');
  response := public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first,'{"takenAt":"2097-11-01"}')
    || '{"subjectIds":["v335-test-author","v335-test-author-private"]}',
    pg_temp.photo_target(third,'{"activity":"已修复派生图"}') || '{"subjectIds":[]}'));
  perform pg_temp.assert_photo(response->'ok'='true' and response->>'moved'='2'
    and (select data->>'visibility'='private' and deleted_at is null and not consented and published_at is null
      and media_key=new_media and checksum=replaced_hash and revoked_at=revoked_stamp
      and data->'subjectIds'='["v335-test-author","v335-test-author-private"]'::jsonb and data->>'creatorId'='v335-test-author'
      from public.cms_items where kind='photo' and id=first) and not public.cms_media_is_live(new_media,false),
    'explicit subjects can change atomically on a private restoration that preserves other roles and records');
  perform pg_temp.assert_photo((select data->'subjectIds'='[]'::jsonb from public.cms_items where kind='photo' and id=third),
    'explicit empty list clears existing subjects');
  perform public.cms_change('trash',jsonb_build_array(pg_temp.photo_target(first)),false);
  response := public.cms_restore_photos(jsonb_build_array(pg_temp.photo_target(first)));
  perform pg_temp.assert_photo(response->'ok'='true' and (select data->'subjectIds'='["v335-test-author","v335-test-author-private"]'::jsonb
    from public.cms_items where kind='photo' and id=first),'omission preserves subjects on restoration');

  response := public.cms_publish_upload(jsonb_build_array(pg_temp.photo_target(first)),true);
  perform pg_temp.assert_photo(response->'ok'='false','private photos require individual opt-in');
  response := public.cms_publish_upload(jsonb_build_array(pg_temp.photo_target(first) || '{"allowPrivate":true}'),false);
  perform pg_temp.assert_photo(response->'ok'='false','individual opt-in does not replace consent');
  delete from storage.objects where bucket_id='cms-media' and name=third_key::text || '/display.webp';
  response := public.cms_publish_upload(jsonb_build_array(pg_temp.photo_target(first) || '{"allowPrivate":true}',
    pg_temp.photo_target(third) || '{"allowPrivate":true}'),true);
  perform pg_temp.assert_photo(response->'ok'='false'
    and (select data->>'visibility'='private' and not consented from public.cms_items where kind='photo' and id=first)
    and not public.cms_media_is_live(new_media,false),'failed publication also rolls back explicit privacy changes');
  response := public.cms_publish_upload(jsonb_build_array(pg_temp.photo_target(first) || '{"allowPrivate":true}'),true);
  perform pg_temp.assert_photo(response->'ok'='true' and public.cms_media_is_live(new_media,false) and not public.cms_media_is_live(first_key,false)
    and not public.cms_media_is_live(second_key,false),'only the approved repaired/restored photo is republished');
end $$;

rollback;
