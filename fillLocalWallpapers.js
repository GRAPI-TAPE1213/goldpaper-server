const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const db = new Database('goldpaper.db');

// Создаём папку uploads, если её нет
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

// Получаем категории
const categories = db.prepare('SELECT id, name FROM categories').all();
if (categories.length === 0) {
  console.error('❌ Нет категорий. Сначала запустите сервер (node server.js) хотя бы раз.');
  process.exit(1);
}

// Очищаем старые обои
db.prepare('DELETE FROM wallpapers').run();

// Функция для создания простого изображения (data:image) и сохранения его в файл
function createLocalImage(filename, bgColor, text) {
  // Для простоты используем Data URL, но сохранять будем в файл
  const { createCanvas } = require('canvas');
  // Если canvas не установлен, предложим установить
  try {
    const canvas = createCanvas(600, 400);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = '24px sans-serif';
    ctx.fillText(text, 50, 200);
    const buffer = canvas.toBuffer('image/png');
    const filePath = path.join(uploadDir, filename);
    fs.writeFileSync(filePath, buffer);
    return `/uploads/${filename}`;
  } catch (err) {
    console.error('❌ Не установлен пакет canvas. Установите: npm install canvas');
    throw err;
  }
}

// Проверяем, установлен ли canvas
try {
  require.resolve('canvas');
} catch (e) {
  console.error('❌ Пакет canvas не установлен. Выполните: npm install canvas');
  process.exit(1);
}

// Создаём 24 изображения
const insert = db.prepare('INSERT INTO wallpapers (title, image_url, category_id) VALUES (?, ?, ?)');
for (let i = 1; i <= 24; i++) {
  const randomCat = categories[Math.floor(Math.random() * categories.length)];
  const filename = `local_${i}.png`;
  const bgColor = `hsl(${Math.floor(Math.random() * 360)}, 70%, 60%)`;
  const imageUrl = createLocalImage(filename, bgColor, `Обои ${i}`);
  insert.run(`Обои ${i}`, imageUrl, randomCat.id);
  console.log(`✅ Добавлено: Обои ${i} в категорию ${randomCat.name}`);
}

console.log(`\n🎉 Готово! Добавлено 24 локальных обоев.`);