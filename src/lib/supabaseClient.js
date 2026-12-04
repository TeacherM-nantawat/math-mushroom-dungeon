import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('Missing Supabase environment variables in .env');
}

// ตัวเชื่อมต่อหลักสำหรับผู้ใช้ที่กำลัง Login อยู่
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true
  }
});

// ตัวเชื่อมต่อแยกแบบไม่จำ Session (ใช้ตอนครูสร้างบัญชีนักเรียนทีละหลายคน เพื่อไม่ให้ Session ครูหลุด!)
export const supabaseIsolatedAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storageKey: 'sb-mushroom-isolated-helper',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false
  }
});