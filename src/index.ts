import dotenv from 'dotenv';
import { QdrantCacheService } from './services/qdrant-cache.service';

dotenv.config();

(async () => {
  const cache = new QdrantCacheService();
  console.log('Qdrant Cache Service is ready');

  // Пример вызова (можно заменить на запуск HTTP-сервера)
  const embedding = await cache.getEmbedding({
    text: 'Пример текста сегмента',
    file_id: 'demo.pdf',
    chunk_index: 0,
    page_start: 1,
    page_end: 1,
    model_name: process.env.DEFAULT_EMBEDDING_MODEL || 'intfloat/e5-large-v2',
  });
  console.log('Эмбеддинг получен, размерность:', embedding.length);
})();