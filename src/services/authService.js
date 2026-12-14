import { supabase, supabaseIsolatedAuth } from '../lib/supabaseClient.js';
import { sendRegistrationMailToTeacher, sendPasswordMailToStudent } from '../lib/gasBridge.js';
import { clearAllTrustedPinSessions } from '../lib/pinBoxUtils.js';

const sessionResetCallbacks = new Set();

export function onSessionReset(fn) {
  if (typeof fn === 'function') sessionResetCallbacks.add(fn);
}

export function runSessionResets() {
  sessionResetCallbacks.forEach((fn) => {
    try { fn(); } catch (e) {}
  });
}

export async function loginWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  if (error) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือยังไม่ได้ลงทะเบียน');
  return data.user;
}

export async function logoutUser() {
  clearAllTrustedPinSessions();
  runSessionResets();
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch (e) {
    console.warn('Sign out cleanup:', e.message);
  }
}

export async function getCurrentProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('ไม่พบข้อมูลโปรไฟล์ในระบบ กรุณาติดต่อครูผู้สอน');
  return data;
}

export async function updateOwnNickname(nickname) {
  const { data, error } = await supabase.rpc('rpc_update_own_nickname', {
    p_nickname: nickname
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function updateOwnIdentity({ nickname, englishName }) {
  const { data, error } = await supabase.rpc('rpc_update_own_identity', {
    p_nickname: nickname,
    p_english_name: englishName
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function submitPasswordResetRequest({ email, memberId, fullName, note }) {
  const { data, error } = await supabase.rpc('rpc_submit_password_reset_request', {
    p_email: email || '',
    p_member_id: memberId || '',
    p_full_name: fullName || '',
    p_note: note || ''
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function fetchPendingPasswordResets() {
  const { data, error } = await supabase.rpc('rpc_admin_list_password_resets');
  if (error || data?.status !== 'success') return [];
  return data.requests || [];
}

export async function adminResetStudentPassword({ targetUserId, newPassword, requestId = null, email = '', memberId = '' }) {
  const { data, error } = await supabase.functions.invoke('admin-reset-password', {
    body: { targetUserId, newPassword, requestId }
  });
  if (error) throw new Error(error.message || 'ไม่สามารถเชื่อมต่อฟังก์ชันรีเซ็ตรหัสผ่าน (กรุณา deploy edge function admin-reset-password)');
  if (data?.status !== 'success') throw new Error(data?.message || 'รีเซ็ตรหัสผ่านไม่สำเร็จ');

  let mailStatus = 'skipped';
  if (email) {
    try {
      const mRes = await sendPasswordMailToStudent({
        email,
        memberId: memberId || 'STUDENT',
        password: newPassword
      });
      mailStatus = mRes?.status || 'sent';
    } catch (e) {}
  }
  return { ...data, mailStatus };
}

export async function adminResolvePasswordReset(requestId, status = 'resolved') {
  const { data, error } = await supabase.rpc('rpc_admin_resolve_password_reset', {
    p_request_id: requestId,
    p_status: status
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function updateOwnProfile({ fullName, className, room, studentSid }) {
  const { data, error } = await supabase.rpc('rpc_update_own_profile', {
    p_full_name: fullName,
    p_class_name: className,
    p_room: room,
    p_student_sid: studentSid
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function changeOwnPin(oldPin, newPin) {
  const { data, error } = await supabase.rpc('rpc_change_own_pin', {
    p_old_pin: oldPin,
    p_new_pin: newPin
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function changeOwnPassword(currentPin, newPassword) {
  await submitPinAction(currentPin, 'verify');
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
  return { status: 'success', message: 'เปลี่ยนรหัสผ่านเข้าสู่ระบบเรียบร้อยแล้ว!' };
}

export async function submitPinAction(pin, action) {
  const { data, error } = await supabase.rpc('verify_or_set_pin', {
    p_pin: pin,
    p_action: action
  });
  if (error) throw new Error(error.message);
  if (data.status !== 'success') throw new Error(data.message);
  return data;
}

export async function requestMembership({ email, studentSid, fullName, className, room, note }) {
  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.rpc('submit_registration_request', {
    p_email: cleanEmail,
    p_student_sid: studentSid.trim(),
    p_full_name: fullName.trim(),
    p_class_name: className,
    p_room: room.trim(),
    p_note: note.trim() || 'ต้องการร่วมกิจกรรม'
  });

  if (error) throw new Error('ไม่สามารถส่งคำขอได้: ' + error.message);
  if (!data || data.status !== 'success') {
    throw new Error(data?.message || 'ไม่สามารถส่งคำขอได้');
  }

  let mailMsg = '';
  try {
    const mailRes = await sendRegistrationMailToTeacher({
      provisionalId: data.provisional_member_id,
      email: cleanEmail,
      studentSid,
      fullName,
      className,
      room,
      note
    });
    mailMsg = mailRes.message || '';
  } catch (mailErr) {
    mailMsg = 'บันทึกคำขอในระบบแล้ว (แต่ส่งเมลอัตโนมัติไม่สำเร็จ กรุณาแจ้งครูโดยตรง)';
  }

  return { request: { provisional_member_id: data.provisional_member_id, id: data.id }, mailMsg };
}

export async function fetchPendingRegistrations() {
  const { data, error } = await supabase
    .from('registration_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function approveRegistrationRequest(reqRow, assignedPassword, useAcademic = true) {
  const { data: signUpData, error: signUpErr } = await supabaseIsolatedAuth.auth.signUp({
    email: reqRow.email,
    password: assignedPassword,
    options: {
      data: {
        full_name: reqRow.full_name,
        student_sid: reqRow.student_sid,
        class_name: reqRow.class_name,
        room: reqRow.room
      }
    }
  });

  if (signUpErr) throw new Error('สร้างบัญชีไม่สำเร็จ: ' + signUpErr.message);

  if (signUpData.user) {
    await supabase
      .from('profiles')
      .update({
        member_id: reqRow.provisional_member_id,
        use_academic: Boolean(useAcademic)
      })
      .eq('id', signUpData.user.id);
  }

  const { data: sessionData } = await supabase.auth.getUser();
  await supabase
    .from('registration_requests')
    .update({ status: 'approved', reviewed_by: sessionData.user?.id })
    .eq('id', reqRow.id);

  await sendPasswordMailToStudent({
    email: reqRow.email,
    memberId: reqRow.provisional_member_id,
    password: assignedPassword
  });

  return reqRow.provisional_member_id;
}

export async function rejectRegistrationRequest(reqId) {
  const { data: sessionData } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('registration_requests')
    .update({ status: 'rejected', reviewed_by: sessionData.user?.id })
    .eq('id', reqId);
  if (error) throw error;
}