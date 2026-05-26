import express, { Request, Response } from 'express';
import { QdrantCacheService } from './services/qdrant-cache.service';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' })); // для больших текстов

const cache = new QdrantCacheService();

// Эндпоинт 1: получение эмбеддинга (с кэшированием)
app.post('/embedding', async (req: Request, res: Response) => {
  try {
    const {
      text,
      file_id,
      subject_id,
      theme_id,
      page_start,
      page_end,
      chunk_index,
      model_name,
    } = req.body;

    if (!text || !file_id || chunk_index === undefined || page_start === undefined || page_end === undefined || !model_name) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const embedding = await cache.getEmbedding({
      text,
      file_id,
      subject_id,
      theme_id,
      page_start,
      page_end,
      chunk_index,
      model_name,
    });

    res.json({ embedding });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Эндпоинт 2: поиск соседей
app.post('/search', async (req: Request, res: Response) => {
  try {
    const { embedding, limit, threshold, file_id, chunk_index, model_name } = req.body;

    if (!embedding || !limit || threshold === undefined || !file_id || chunk_index === undefined || !model_name) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const neighbors = await cache.searchNeighbors({
      embedding,
      limit,
      threshold,
      file_id,
      chunk_index,
      model_name,
    });

    res.json({ neighbors });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Эндпоинт 3: проверка кэширования документа
app.post('/check-document', async (req: Request, res: Response) => {
  try {
    const { file_id, segments, model_name } = req.body;

    if (!file_id || !segments || !model_name) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    const isCached = await cache.isDocumentCached({
      file_id,
      segments,
      model_name,
    });

    res.json({ isCached });
  } catch (err: any) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.CACHE_SERVICE_PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Qdrant Cache HTTP service running on http://localhost:${PORT}`);
});