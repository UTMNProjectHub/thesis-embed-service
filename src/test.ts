import dotenv from 'dotenv';
import { QdrantCacheService } from './services/qdrant-cache.service';

dotenv.config();

(async () => {
  const cache = new QdrantCacheService();
  const embedding = await cache.getEmbedding({
    text: 'Экология ТюмГУ',
    file_id: 'test.pdf',
    chunk_index: 0,
    page_start: 1,
    page_end: 1,
    model_name: process.env.DEFAULT_EMBEDDING_MODEL || 'intfloat/e5-large-v2',
  });
  console.log('Эмбеддинг получен, размерность:', embedding.length);

  const neighbors = await cache.searchNeighbors({
    embedding,
    limit: 3,
    threshold: 0.7,
    file_id: 'test.pdf',
    chunk_index: 0,
    model_name: process.env.DEFAULT_EMBEDDING_MODEL || 'intfloat/e5-large-v2',
  });
  console.log('Найдено соседей:', neighbors.length);
})();