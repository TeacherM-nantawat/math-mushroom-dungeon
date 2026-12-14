import { supabase } from './supabaseClient.js';
import { isAppInstalled } from './pwaInstall.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export function getScreenNotificationStatus() {
  if (!('Notification' in window)) {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos && !isAppInstalled()) return 'ios-need-install';
    return 'unsupported';
  }
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function subscribeAndSaveWebPush({ throwOnMissingKey = false, forceResubscribe = false } = {}) {
  const vapidPub = (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  if (!vapidPub) {
    if (throwOnMissingKey) {
      throw new Error('ยังไม่ได้ตั้งค่า VITE_VAPID_PUBLIC_KEY ในไฟล์ .env หรือ Environment Variables ของโฮสต์');
    }
    return { saved: false, reason: 'missing_vapid_key' };
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { saved: false, reason: 'unsupported_push_manager' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();

  if (sub && forceResubscribe) {
    try {
      await sub.unsubscribe();
    } catch (e) {}
    sub = null;
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPub)
    });
  }

  const json = sub.toJSON();
  if (!json?.endpoint || !json?.keys?.p256dh || !json?.keys?.auth) {
    throw new Error('เบราว์เซอร์ไม่ส่งค่า Push Keys กลับมา');
  }

  const { error } = await supabase.rpc('rpc_save_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_user_agent: navigator.userAgent || ''
  });
  if (error) {
    throw new Error('บันทึก Push ลงฐานข้อมูลไม่สำเร็จ: ' + error.message);
  }

  return { saved: true };
}

export async function syncPushSubscriptionIfGranted() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    await subscribeAndSaveWebPush({ throwOnMissingKey: false, forceResubscribe: false });
  } catch (e) {
    console.warn('Auto sync push skipped:', e.message);
  }
}

export async function enableScreenNotifications() {
  const status = getScreenNotificationStatus();
  if (status === 'ios-need-install') {
    throw new Error('บน iPhone/iPad ต้องกด "แชร์ -> เพิ่มไปยังหน้าจอโฮม" แล้วเปิดจากไอคอนแอปก่อนจึงจะเปิดแจ้งเตือนได้ครับ');
  }
  if (status === 'unsupported') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือนบนหน้าจอ');
  }

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error('คุณยังไม่ได้อนุญาตสิทธิ์การแจ้งเตือน (สามารถเปิดได้ที่ตั้งค่าเบราว์เซอร์)');
  }

  await subscribeAndSaveWebPush({ throwOnMissingKey: true, forceResubscribe: true });

  await showOsScreenNotification({
    title: 'เปิดรับแจ้งเตือนสำเร็จ!',
    body: 'ต่อไปเมื่อมีข่าวสาร ตรวจงาน หรือเงินเข้า ระบบจะเด้งแจ้งเตือนแบบ IG/FB ทันที',
    tag: 'wcmath-welcome'
  });

  return 'granted';
}

export async function showOsScreenNotification({ title, body = '', tag = 'wcmath-notif' }) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/logo.png',
        badge: '/logo.png',
        tag,
        renotify: true,
        data: { url: '/' }
      });
      return;
    }
    new Notification(title, { body, icon: '/logo.png', tag });
  } catch (e) {}
}