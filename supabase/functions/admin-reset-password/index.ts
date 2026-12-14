// @ts-nocheck
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ status: 'error', message: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const { data: { user }, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !user) {
      return new Response(JSON.stringify({ status: 'error', message: 'Session invalid' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: callerProf } = await adminClient.from('profiles').select('role, full_name').eq('id', user.id).single();
    if (callerProf?.role !== 'admin') {
      return new Response(JSON.stringify({ status: 'error', message: 'Admin only' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { targetUserId, newPassword, requestId } = await req.json();
    if (!targetUserId || !newPassword || String(newPassword).length < 6) {
      return new Response(JSON.stringify({ status: 'error', message: 'ต้องระบุ User ID และรหัสผ่านใหม่อย่างน้อย 6 ตัวอักษร' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { error: updErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
      password: String(newPassword)
    });
    if (updErr) throw new Error(updErr.message);

    if (requestId) {
      await adminClient
        .from('password_reset_requests')
        .update({ status: 'resolved', reviewed_by: user.id, reviewed_at: new Date().toISOString() })
        .eq('id', requestId);
    }

    await adminClient.from('admin_audit_logs').insert({
      admin_id: user.id,
      admin_name: callerProf.full_name || 'Admin',
      action_type: 'ADMIN_RESET_PASSWORD',
      target_info: targetUserId,
      detail: 'แอดมินรีเซ็ตรหัสผ่านใหม่ให้นักเรียน'
    });

    return new Response(JSON.stringify({ status: 'success', message: 'อัปเดตรหัสผ่านใหม่ในระบบ Authentication สำเร็จ!' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});