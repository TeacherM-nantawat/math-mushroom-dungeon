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

  // หากตั้งค่า VITE_VAPID_PUBLIC_KEY ไว้ จะผูก Web Push Subscribe สำหรับแจ้งเตือนตอนปิดแอปด้วย
  const vapidPub = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (vapidPub && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPub)
        });
      }
      const json = sub.toJSON();
      if (json?.endpoint && json?.keys?.p256dh && json?.keys?.auth) {
        await supabase.rpc('rpc_save_push_subscription', {
          p_endpoint: json.endpoint,
          p_p256dh: json.keys.p256dh,
          p_auth: json.keys.auth,
          p_user_agent: navigator.userAgent || ''
        });
      }
    } catch (e) {
      console.warn('Web Push subscribe skipped:', e.message);
    }
  }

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