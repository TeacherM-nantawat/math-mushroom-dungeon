import { supabase, supabaseIsolatedAuth } from '../lib/supabaseClient.js';
import { sendRegistrationMailToTeacher, sendPasswordMailToStudent } from '../lib/gasBridge.js';

export async function loginWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });
  if (error) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือยังไม่ได้ลงทะเบียน');
  return data.user;
}

export async function logoutUser() {
  await supabase.auth.signOut();
}

export async function getCurrentProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return data;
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

export async function approveRegistrationRequest(reqRow, assignedPassword) {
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
      .update({ member_id: reqRow.provisional_member_id })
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