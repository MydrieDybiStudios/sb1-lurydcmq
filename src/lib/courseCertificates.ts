import logoUrl from '../logos/logo.png';

export type CertificateRecord = { score: number; total: number; percentage: number; completed_at: string; certificate_id?: string | null };

async function fileCache(key: string, blob?: Blob): Promise<Blob | undefined> {
  if (!globalThis.indexedDB) return undefined;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vguru-certificates', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('pdf');
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve(undefined);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('pdf', blob ? 'readwrite' : 'readonly');
      const store = tx.objectStore('pdf');
      const operation = blob ? store.put(blob, key) : store.get(key);
      tx.oncomplete = () => { db.close(); resolve(blob || operation.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

const DESIGN_VERSION = 'rig-strata-a4-v4';
const FACE = '"Manrope Variable", "Segoe UI", Arial, sans-serif';

function drawFit(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, maxLines: number, preferredSize: number, weight: number) {
  const normalized = text.trim().replace(/\s+/g, ' ');
  for (let size = preferredSize; size >= 12; size -= 2) {
    ctx.font = weight + ' ' + size + 'px ' + FACE;
    const lines: string[] = [];
    let line = '';
    for (const word of normalized.split(' ')) {
      if (line && ctx.measureText(line + ' ' + word).width > width) {
        lines.push(line);
        line = '';
      }
      for (const char of word) {
        const next = line + char;
        if (ctx.measureText(next).width > width) {
          lines.push(line);
          line = char;
        } else line = next;
      }
      line += ' ';
    }
    if (line.trim()) lines.push(line.trim());
    if (lines.length <= maxLines) {
      lines.forEach((entry, index) => ctx.fillText(entry, x, y + index * size * 1.12));
      return;
    }
  }
  ctx.fillText(normalized, x, y, width);
}

async function makePdf(record: CertificateRecord, userName: string, courseName: string) {
  const canvas = document.createElement('canvas');
  const W = 2480, H = 1754;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas не поддерживается');
  const logo = new Image();
  logo.src = logoUrl;
  const scene = new Image();
  scene.src = import.meta.env.BASE_URL + 'images/rig-1751.webp';
  await Promise.all([
    scene.decode().catch(() => null),
    logo.decode().catch(() => null),
    document.fonts?.load('750 38px "Manrope Variable"', 'ЮГРА.НЕФТЬ Certificate').catch(() => null),
    document.fonts?.load('500 38px "Manrope Variable"', 'Дата завершения Digital').catch(() => null),
  ]);
  ctx.textBaseline = 'alphabetic';
  const ink = '#182530', muted = '#465563', amber = '#a46817';
  const rect = (x: number, y: number, width: number, height: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  };
  const line = (x: number, y: number, width: number, color = '#d5d9d9') => rect(x, y, width, 3, color);
  const text = (value: string, x: number, y: number, size: number, weight = 500, color = ink) => {
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px ' + FACE;
    ctx.fillText(value, x, y);
  };

  rect(0, 0, W, H, '#ffffff');
  const rail = {x:1540, y:80, width:858, height:1594};
  rect(rail.x, rail.y, rail.width, rail.height, '#141d25');
  if (scene.naturalWidth) {
    const scale = Math.max(rail.width / scene.naturalWidth, rail.height / scene.naturalHeight);
    const sw = rail.width / scale, sh = rail.height / scale;
    const sx = Math.max(0, Math.min(scene.naturalWidth - sw, scene.naturalWidth * .657 - sw / 2));
    ctx.drawImage(scene, sx, (scene.naturalHeight - sh) / 2, sw, sh, rail.x, rail.y, rail.width, rail.height);
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rail.x, rail.y, rail.width, rail.height);
    ctx.clip();
    for (let layer = 0; layer < 12; layer++) {
      ctx.beginPath();
      ctx.moveTo(rail.x, 668 + layer * 82);
      ctx.bezierCurveTo(1800, 618 + layer * 78, 2080, 988 + layer * 56, rail.x + rail.width, 762 + layer * 76);
      ctx.strokeStyle = layer === 5 ? '#e2a546' : '#52616b';
      ctx.lineWidth = layer === 5 ? 4 : 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  const vignette = ctx.createLinearGradient(0, rail.y, 0, rail.y + rail.height);
  vignette.addColorStop(0, '#111b2655');
  vignette.addColorStop(.3, '#111b2600');
  vignette.addColorStop(.68, '#111b2612');
  vignette.addColorStop(1, '#111b26dc');
  ctx.fillStyle = vignette;
  ctx.fillRect(rail.x, rail.y, rail.width, rail.height);
  rect(rail.x, rail.y, 5, rail.height, '#e2a63f');
  text('ИНЖЕНЕРНОЕ ОБРАЗОВАНИЕ', 1598, 1572, 31, 800, '#ffd18a');
  text('Цифровая образовательная среда', 1598, 1618, 27, 600, '#f6f4ed');
  ctx.strokeStyle = '#aeb9be';
  ctx.lineWidth = 2;
  ctx.strokeRect(82, 80, W - 164, H - 160);
  rect(157, 139, 102, 102, ink);
  if (logo.naturalWidth) {
    const scale = Math.min(88 / logo.naturalWidth, 88 / logo.naturalHeight);
    const w = logo.naturalWidth * scale, h = logo.naturalHeight * scale;
    ctx.drawImage(logo, 208 - w / 2, 190 - h / 2, w, h);
  }
  text('ЮГРА.НЕФТЬ', 288, 185, 48, 800);
  text('Технологическая академия Югры', 290, 231, 28, 600, muted);
  line(158, 296, 1296);

  text('ЗАВЕРШЕНИЕ КУРСА', 158, 427, 33, 800, amber);
  text('Сертификат', 151, 594, 153, 800);
  rect(158, 641, 108, 6, '#e2a63f');
  text('ПОДТВЕРЖДАЕТ, ЧТО', 158, 746, 28, 750, muted);
  ctx.fillStyle = ink;
  drawFit(ctx, userName, 153, 864, 1295, 2, 96, 800);
  text('успешно завершил(а) курс', 158, 1060, 34, 500, muted);
  ctx.fillStyle = ink;
  drawFit(ctx, '«' + courseName + '»', 158, 1146, 1295, 3, 60, 750);

  rect(158, 1394, 1296, 148, '#f0f2f1');
  rect(158, 1394, 7, 148, '#e2a63f');
  rect(615, 1417, 3, 104, '#cad1d2');
  rect(1050, 1417, 3, 104, '#cad1d2');
  const date = new Date(record.completed_at).toLocaleDateString('ru-RU');
  text('ДАТА ЗАВЕРШЕНИЯ', 192, 1446, 22, 800, muted);
  text(date, 192, 1504, 42, 750);
  text('ПРАВИЛЬНЫЕ ОТВЕТЫ', 651, 1446, 22, 800, muted);
  text(record.score + ' из ' + record.total, 651, 1504, 42, 750);
  text('РЕЗУЛЬТАТ', 1087, 1446, 22, 800, muted);
  text(record.percentage + '%', 1087, 1504, 42, 750);
  text('Номер записи: '+record.certificate_id, 158, 1622, 24, 500, muted);

  const pngBlob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!pngBlob) throw new Error('Ошибка при создании изображения сертификата');
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Сертификат о завершении курса');
  pdf.setAuthor('Югра.Нефть');
  const page = pdf.addPage([841.89, 595.28]);
  const image = await pdf.embedPng(await pngBlob.arrayBuffer());
  page.drawImage(image, {x:0, y:0, width:841.89, height:595.28});
  return new Blob([await pdf.save()], {type:'application/pdf'});
}

export async function downloadCourseCertificate(owner: string, courseId: number | string, userName: string, courseName: string, record: CertificateRecord) {
  if (!record.certificate_id || record.percentage < 70 || !Number.isFinite(Date.parse(record.completed_at))) throw new Error('Нет подтверждённой даты завершения курса.');
  const key = JSON.stringify([owner, String(courseId), record.completed_at, record.certificate_id, DESIGN_VERSION, userName, courseName, record.score, record.total, record.percentage]);
  let blob = await fileCache(key).catch(() => undefined);
  if (!blob) {
    blob = await makePdf(record, userName, courseName);
    void fileCache(key, blob).catch(() => {});
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = ('Сертификат_' + userName + '_' + courseName).replace(/[^\p{L}\p{N}_. -]/gu, '').replace(/ +/g, '_') + '.pdf';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

