const Database = require('better-sqlite3');
const db = new Database('goldpaper.db');

// 24 изображения из разных надёжных стоков (Pexels, Unsplash, Pixabay)
const images = [
  'https://images.pexels.com/photos/1054218/pexels-photo-1054218.jpeg',
  'https://images.pexels.com/photos/1261728/pexels-photo-1261728.jpeg',
  'https://images.pexels.com/photos/1269968/pexels-photo-1269968.jpeg',
  'https://images.pexels.com/photos/1293120/pexels-photo-1293120.jpeg',
  'https://images.pexels.com/photos/1303098/pexels-photo-1303098.jpeg',
  'https://images.pexels.com/photos/1028599/pexels-photo-1028599.jpeg',
  'https://images.pexels.com/photos/1133957/pexels-photo-1133957.jpeg',
  'https://images.pexels.com/photos/1181271/pexels-photo-1181271.jpeg',
  'https://images.pexels.com/photos/1181277/pexels-photo-1181277.jpeg',
  'https://images.pexels.com/photos/1268849/pexels-photo-1268849.jpeg',
  'https://images.pexels.com/photos/1133959/pexels-photo-1133959.jpeg',
  'https://images.pexels.com/photos/1293121/pexels-photo-1293121.jpeg',
  'https://images.pexels.com/photos/158163/clouds-cloudy-agriculture-farm-158163.jpeg',
  'https://images.pexels.com/photos/112460/pexels-photo-112460.jpeg',
  'https://images.pexels.com/photos/416160/pexels-photo-416160.jpeg',
  'https://images.pexels.com/photos/546819/pexels-photo-546819.jpeg',
  'https://images.pexels.com/photos/2356045/pexels-photo-2356045.jpeg',
  'https://images.pexels.com/photos/161154/stained-glass-spiral-pattern-abstract-161154.jpeg',
  'https://images.pexels.com/photos/1671325/pexels-photo-1671325.jpeg',
  'https://images.unsplash.com/photo-1541701494587-cb58502866ab',
  'https://images.unsplash.com/photo-1501854140801-50d01698950b',
  'https://images.unsplash.com/photo-1506905925346-21bda4d32df4',
  'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05',
  'https://images.unsplash.com/photo-1441974231531-c6227db76b6e'
];

// Получаем все категории
const categories = db.prepare('SELECT id, name FROM categories').all();
if (categories.length === 0) {
  console.error('❌ Нет категорий. Сначала запустите сервер (node server.js), чтобы создать категории.');
  process.exit(1);
}

// Очищаем старые обои (чтобы не было дубликатов)
db.prepare('DELETE FROM wallpapers').run();

const insert = db.prepare('INSERT INTO wallpapers (title, image_url, category_id) VALUES (?, ?, ?)');

for (let i = 0; i < images.length; i++) {
  const randomCat = categories[Math.floor(Math.random() * categories.length)];
  const title = `Обои ${i+1}`;
  insert.run(title, images[i], randomCat.id);
  console.log(`Добавлено: ${title} (${randomCat.name})`);
}

console.log(`\n✅ Добавлено ${images.length} новых обоев.`);