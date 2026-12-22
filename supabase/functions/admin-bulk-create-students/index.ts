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
    const { data: callerProf } = await adminClient
      .from('profiles')
      .select('role, full_name')
      .eq('id', user.id)
      .single();

    if (callerProf?.role !== 'admin') {
      return new Response(JSON.stringify({ status: 'error', message: 'Admin only' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body = await req.json();
    const students = Array.isArray(body?.students) ? body.students : [];
    if (students.length === 0) {
      return new Response(JSON.stringify({ status: 'error', message: 'ไม่พบรายชื่อนักเรียนที่ส่งเข้ามา' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const { data: existingMids } = await adminClient.from('profiles').select('member_id');
    const { data: pendingMids } = await adminClient.from('registration_requests').select('provisional_member_id');
    const usedIds = new Set<string>([
      ...(existingMids || []).map((r: any) => String(r.member_id || '')),
      ...(pendingMids || []).map((r: any) => String(r.provisional_member_id || ''))
    ]);

    let seq = usedIds.size + 1;
    const nextMemberId = () => {
      while (true) {
        const candidate = `MSH-${String(seq).padStart(4, '0')}`;
        seq += 1;
        if (!usedIds.has(candidate)) {
          usedIds.add(candidate);
          return candidate;
        }
      }
    };

    let successCount = 0;
    const errors: string[] = [];

    for (const s of students) {
      const rowNum = s?.row_num ?? '?';
      const email = String(s?.email || '').trim().toLowerCase();
      const password = String(s?.password || '').trim();
      const fullName = String(s?.full_name || '').trim();
      const studentSid = String(s?.student_sid || '').trim();
      const className = String(s?.class_name || 'ม.5').trim() || 'ม.5';
      const room = String(s?.room || '').trim();
      const initialCash = Number.isFinite(Number(s?.initial_cash)) ? Number(s.initial_cash) : 5000;
      const useAcademic = s?.use_academic !== false;

      if (!email || !fullName) {
        errors.push(`แถว ${rowNum} (${email || '-'}): ขาดอีเมลหรือชื่อ-สกุล`);
        continue;
      }
      if (password.length < 6) {
        errors.push(`แถว ${rowNum} (${email}): รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร`);
        continue;
      }

      const memberId = nextMemberId();
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          member_id: memberId,
          student_sid: studentSid,
          full_name: fullName,
          class_name: className,
          room,
          role: 'student',
          use_academic: useAcademic,
          initial_cash: initialCash
        }
      });

      if (createErr) {
        errors.push(`แถว ${rowNum} (${email}): ${createErr.message}`);
        continue;
      }

      if (created?.user?.id) {
        await adminClient
          .from('profiles')
          .update({ member_id: memberId, use_academic: useAcademic })
          .eq('id', created.user.id);
      }
      successCount += 1;
    }

    if (successCount > 0) {
      await adminClient.from('admin_audit_logs').insert({
        admin_id: user.id,
        admin_name: callerProf.full_name || 'Admin',
        action_type: 'CSV_BULK_CREATE_STUDENTS',
        target_info: `${successCount} accounts`,
        detail: `นำเข้าบัญชีนักเรียนผ่าน CSV สำเร็จ ${successCount} คน (ผิดพลาด ${errors.length})`
      });
    }

    return new Response(JSON.stringify({ status: 'success', successCount, errors }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});