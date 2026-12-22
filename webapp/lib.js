export const tg = window.Telegram?.WebApp;

// Endpoint chaqiruvi. Xato bo'lsa Error tashlaydi, matni foydalanuvchiga ko'rsatishga tayyor.
export function call(name, input = {}) {
  return new Promise((resolve, reject) => {
    if (!tg?.Serverless) {
      reject(new Error("Ilovani Telegram ichida, yangilangan versiyada oching."));
      return;
    }
    tg.Serverless.call(name, input, (err, result) => {
      if (!err) resolve(result);
      else reject(new Error(err.type === 'ENDPOINT_ERROR' ? err.message : "Ulanib bo'lmadi. Qayta urinib ko'ring."));
    });
  });
}

// el('button', { class: 'quiet', onclick }, 'Matn', bola)
// Matn faqat text node bo'lib qo'shiladi, shuning uchun ism ichidagi HTML ishlamaydi.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

let toastTimer;
export function toast(text) {
  const box = document.getElementById('toast');
  box.textContent = text;
  box.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 3000);
}

// Tugmani so'rov tugaguncha o'chirib turadi va xatoni ko'rsatadi.
export function action(fn) {
  return async (event) => {
    event.preventDefault();
    const button = event.submitter ?? event.currentTarget;
    button.disabled = true;
    try {
      await fn(event);
    } catch (e) {
      toast(e.message);
      tg?.HapticFeedback?.notificationOccurred('error');
    } finally {
      button.disabled = false;
    }
  };
}

export function confirmDialog(text) {
  return new Promise((resolve) => {
    if (tg?.showConfirm) tg.showConfirm(text, resolve);
    else resolve(window.confirm(text));
  });
}

export function openTelegram(url) {
  if (tg?.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

const tashkent = (unix) => new Date((unix + 5 * 3600) * 1000).toISOString();
// Toshkent vaqti: "2027-01-01T10:00" (input uchun) va "01.01.2027 10:00" (ko'rsatish uchun)
export const toInput = (unix) => tashkent(unix).slice(0, 16);
export function showTime(unix) {
  const [date, time] = toInput(unix).split('T');
  return `${date.split('-').reverse().join('.')} ${time}`;
}

export const placeBadge = (n) => el('span', { class: `place p${n}` }, String(n));
