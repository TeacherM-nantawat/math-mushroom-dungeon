const GAS_URL = import.meta.env.VITE_GAS_BRIDGE_URL;
const GAS_SECRET = import.meta.env.VITE_GAS_API_SECRET;

async function postToGas(payload) {
  if (!GAS_URL) {
    throw new Error('ยังไม่ได้ตั้งค่า VITE_GAS_BRIDGE_URL ในไฟล์ .env');
  }
  const res = await fetch(GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // ใช้ text/plain เพื่อเลี่ยง CORS Preflight ของ GAS
    body: JSON.stringify({ ...payload, secret: GAS_SECRET })
  });
  const data = await res.json();
  if (data.status === 'error') throw new Error(data.message);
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
  if (!GAS_URL) return { status: 'skipped', message: 'บันทึกคำขอลงฐานข้อมูลแล้ว (ข้ามการส่งเมลเนื่องจากยังไม่ต่อ GAS URL)' };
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
}

export async function sendPasswordMailToStudent({ email, memberId, password }) {
  if (!GAS_URL) return { status: 'skipped', message: 'สร้างบัญชีสำเร็จ (กรุณาแจ้งรหัสผ่านให้นักเรียนด้วยตนเอง)' };
  return await postToGas({
    action: 'send_password_to_student',
    email,
    memberId,
    password
  });
}