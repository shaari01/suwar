// صفحة الملصقات (على طريقة VivaVideo): شبكة رموز تعبيرية وملصقاتك في منطقة الأدوات الثابتة،
// لمسة تضيف الملصق وسط اللوحة طبقةً عادية تُحرَّك وتُكبَّر وتُدار بالإصبع، وتُحذف من ✕ على إطارها.
import { h, toast } from '../ui/dom.js';
import { mk, ctx2d } from '../core/canvas.js';
import { createImageLayer } from '../core/doc.js';
import { listElements } from '../core/store.js';

export const STICKER_SETS = {
  faces: '😀 😂 🤣 😍 🥰 😘 😎 🤩 🥳 😇 🤔 🙄 😴 😭 😡 😱 🤗 🤫 😋 😜 🤪 🥺 😢 😤 🤯 😬 🙈 🙉 🙊 👍 👏 🙏 💪 ✌️ 👌 🤝'.split(' '),
  hearts: '❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💖 💗 💓 💞 💕 💘 💝 💟 ❣️ 💔 😻 💐 🌹 🌷 💋 💌'.split(' '),
  nature: '🌸 🌺 🌻 🌼 🌿 🍀 🍃 🍂 🍁 🌴 🌵 🌙 ⭐ 🌟 ✨ ☀️ 🌈 ☁️ ⛄ 🔥 💧 🌊 🦋 🐝 🐞 🐱 🐶 🐦 🕊️ 🐟'.split(' '),
  party: '🎉 🎊 🎈 🎁 🎂 🍰 🕯️ 🏆 🥇 🎵 🎶 📸 🎬 💡 📌 ✅ ❌ ❗ ❓ 💯 🆕 🔝 ⬆️ ⬇️ ➡️ ⬅️ ☪️ 🕌 🌙 🇸🇦'.split(' ')
};

const EMOJI_FONT = '"Noto Color Emoji", "Samsung Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

/** يرسم الرمز في لوحة شفافة مقصوصة على حدوده */
export function emojiCanvas(ch, size = 256) {
  const c = mk(size, size);
  const g = ctx2d(c);
  g.font = `${Math.round(size * 0.8)}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, size / 2, size / 2 + size * 0.04);
  return c;
}

let nth = 0;
/** يضيف ملصقًا (لوحة) وسط اللوحة بحجم مناسب، ويحدده */
export function addStickerLayer(app, canvas, name = 'ملصق') {
  const doc = app.doc;
  const l = createImageLayer(canvas, { name, doc });
  const k = (Math.min(doc.width, doc.height) / 4) / Math.max(canvas.width, canvas.height);
  l.sx = l.sy = k;
  // كل ملصق جديد يزاح قليلًا حتى لا يغطي ما قبله
  const off = ((nth++ % 5) - 2) * Math.min(doc.width, doc.height) * 0.06;
  l.x = doc.width / 2 + off;
  l.y = doc.height / 2 + off;
  app.addLayer(l, { label: 'ملصق' });
  return l;
}

/** شبكة رموز قابلة للتمرير الأفقي (منطقة الأدوات الثابتة) */
export function emojiGrid(app, set) {
  return h('div', { class: 'stkgrid', 'data-testid': 'stk-grid' },
    STICKER_SETS[set].map((ch) => h('button', { type: 'button', class: 'stk', 'data-testid': 'stk', title: 'ملصق', onclick: () => addStickerLayer(app, emojiCanvas(ch)) }, ch)));
}

/** ملصقاتي: ما أضافه المستخدم في «موادي» (فئة الملصقات) */
export function myStickersGrid(app) {
  const grid = h('div', { class: 'stkgrid', 'data-testid': 'stk-mine' });
  listElements().then((all) => {
    const mine = all.filter((e) => e.category === 'sticker');
    if (!mine.length) {
      grid.append(h('button', { type: 'button', class: 'stk stk-add', title: 'موادي', onclick: async () => (await import('./assets.js')).assetsDialog(app) }, '+'));
      return;
    }
    for (const e of mine) {
      const img = h('img', { alt: '' });
      if (e.thumb) img.src = URL.createObjectURL(e.thumb);
      grid.append(h('button', { type: 'button', class: 'stk stk-img', title: e.name, onclick: async () => {
        const { addElementToDoc } = await import('./library.js');
        const l = await addElementToDoc(app, e.id);
        if (!l) toast('تعذّر فتح الملصق');
      } }, img));
    }
  });
  return grid;
}
