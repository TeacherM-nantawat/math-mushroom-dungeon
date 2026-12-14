export function compressImageFile(file, maxDim = 1400, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      const base64Data = canvas.toDataURL('image/jpeg', quality);
      const baseName = String(file.name || 'image').replace(/\.[^.]+$/, '');
      resolve({
        base64Data,
        mimeType: 'image/jpeg',
        fileName: `${baseName}.jpg`
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'));
    };

    img.src = objectUrl;
  });
}

export async function prepareUploadPayload(file, maxDim = 1400, quality = 0.82) {
  if (!file) throw new Error('ไม่พบไฟล์');
  if (file.type && file.type.startsWith('image/')) {
    return await compressImageFile(file, maxDim, quality);
  }
  if (file.size > 3 * 1024 * 1024) {
    throw new Error('ไฟล์ PDF ต้องมีขนาดไม่เกิน 3MB');
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve({
      base64Data: e.target.result,
      mimeType: file.type || 'application/pdf',
      fileName: file.name
    });
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}