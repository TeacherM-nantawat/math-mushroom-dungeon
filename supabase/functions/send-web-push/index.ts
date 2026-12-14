// @ts-nocheck
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as webpush from 'jsr:@negrel/webpush@0.5.0';

Deno.serve(async (req) => {
  try {
    const vapidJson = Deno.env.get('VAPID_KEYS_JWK');
    if (!vapidJson) {
      return new Response(JSON.stringify({ status: 'skipped', message: 'Missing VAPID_KEYS_JWK' }));
    }

    const payload = await req.json();
    const record = payload?.record;
    if (!record?.user_id) return new Response('no record', { status: 200 });

    const vapidKeys = await webpush.importVapidKeys(JSON.parse(vapidJson));
    const appServer = await webpush.ApplicationServer.new({
      contactInformation: 'mailto:admin@wcmath.local',
      vapidKeys
    });

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: subs } = await supabaseAdmin
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', record.user_id);

    if (!subs || subs.length === 0) return new Response('no subs', { status: 200 });

    const msgText = JSON.stringify({
      title: record.title || 'wcMath แจ้งเตือนใหม่',
      body: record.body || '',
      url: '/'
    });

    for (const s of subs) {
      try {
        const subscriber = appServer.subscribe({
          endpoint: s.endpoint,
          keys: { p256dh: s.p256dh, auth: s.auth }
        });
        await subscriber.pushTextMessage(msgText, {});
      } catch (pushErr) {
        if (String(pushErr?.message || '').includes('410') || String(pushErr?.message || '').includes('404')) {
          await supabaseAdmin.from('push_subscriptions').delete().eq('id', s.id);
        }
      }
    }

    return new Response(JSON.stringify({ status: 'sent', count: subs.length }), { status: 200 });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
});