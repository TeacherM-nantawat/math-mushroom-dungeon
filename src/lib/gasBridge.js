import { supabase } from './supabaseClient.js';

async function postToGas(payload) {
  const { data, error } = await supabase.functions.invoke('gas-proxy', {
    body: payload
  });
  if (error) throw new Error(error.message || 'เชื่อมต่อ GAS Proxy ไม่สำเร็จ');
  if (data?.status === 'error') throw new Error(data.message);
  return data;
}

export async function uploadFileToDrive({ base64Data, fileName, mimeType, folderType = 'work' }) {
  return await postToGas({
    action: 'upload_file',
    base64Data,
    fileName,
    mimeType,
    folderType
  });
}

export async function sendRegistrationMailToTeacher({ provisionalId, email, studentSid, fullName, className, room, note }) {
  try {
    return await postToGas({
      action: 'send_registration_email',
      provisionalId,
      email,
      studentSid,
      fullName,
      className,
      room,
      note
    });
  } catch (e) {
    return { status: 'skipped', message: 'บันทึกคำขอลงฐานข้อมูลแล้ว (ข้ามการส่งเมล: ' + e.message + ')' };
  }
}

export async function sendPasswordMailToStudent({ email, memberId, password }) {
  try {
    return await postToGas({
      action: 'send_password_to_student',
      email,
      memberId,
      password
    });
  } catch (e) {
    return { status: 'skipped', message: 'สร้างบัญชีสำเร็จ (กรุณาแจ้งรหัสผ่านให้นักเรียนด้วยตนเอง)' };
  }
}