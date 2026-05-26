import { QdrantClient } from '@qdrant/js-client-rest';
import { createHash } from 'crypto';
import { v5 as uuidv5 } from 'uuid';
import { computeHash } from '../utils/hash';
//import { SegmentPayload, Neighbor, SegmentToCheck } from '../types';
import { generateEmbedding } from '../embedders/embedding.client';

const UUID_NAMESPACE = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

// ---------- Интерфейсы ----------
export interface SegmentPayload {
  text: string;
  file_id: string;
  subject_id?: string;
  theme_id?: string;
  page_start: number;
  page_end: number;
  chunk_index: number;
  model_name: string;
  hash: string;
}

export interface Neighbor {
  embedding: number[];
  text: string;
  file_id: string;
  chunk_index: number;
  score: number;      // косинусная близость
}

export interface SegmentToCheck {
  text: string;
  chunk_index: number;
}

// ---------- Сервис ----------
export class QdrantCacheService {
  private client: QdrantClient;
  private defaultVectorSize: number = 768; 

  constructor(qdrantUrl: string = process.env.QDRANT_URL || 'http://localhost:6333') {
    this.client = new QdrantClient({ url: qdrantUrl });
  }

  // Вспомогательный метод – получение имени коллекции по модели
  private getCollectionName(modelName: string): string {
    // Заменяем недопустимые символы, например "intfloat/e5-large-v2" -> "intfloat_e5_large_v2"
    const safeName = modelName.replace(/[^a-zA-Z0-9_-]/g, '_');
    return `segments_${safeName}`;
  }

  // Убедиться, что коллекция существует
  private async ensureCollection(modelName: string, vectorSize?: number): Promise<void> {
    const collectionName = this.getCollectionName(modelName);
    const collections = await this.client.getCollections();
    const exists = collections.collections.some(c => c.name === collectionName);
    if (!exists) {
      await this.client.createCollection(collectionName, {
        vectors: {
          size: vectorSize || this.defaultVectorSize,
          distance: 'Cosine',   // косинусная близость
        },
      });
      console.log(`[Qdrant] Коллекция ${collectionName} создана (размерность ${vectorSize || this.defaultVectorSize})`);
    }
  }

  // Вычисление хеша текста (SHA-256)
  private computeHash(text: string): string {
    return createHash('sha256').update(text).digest('hex');
  }

  // --------------------------------------------------------------
  // I. Получение эмбеддинга (с кэшированием)
  // --------------------------------------------------------------
  async getEmbedding(params: {
    text: string;
    file_id: string;
    subject_id?: string;
    theme_id?: string;
    page_start: number;
    page_end: number;
    chunk_index: number;
    model_name: string;
  }): Promise<number[]> {
    const { text, file_id, subject_id, theme_id, page_start, page_end, chunk_index, model_name } = params;
    const hash = this.computeHash(text);
    const collectionName = this.getCollectionName(model_name);
    const pointId = uuidv5(`${file_id}_${chunk_index}`, UUID_NAMESPACE); // уникальный ID внутри файла

    await this.ensureCollection(model_name);

    // 1. Проверяем существование точки с таким же ID и хешем
    try {
      const point = await this.client.retrieve(collectionName, {
        ids: [pointId],
        with_vector: true,
        with_payload: true,
      });
      if (point.length > 0) {
        const existing = point[0];
        if (existing.payload?.hash === hash && existing.payload?.model_name === model_name) {
          console.log(`[Cache] HIT для ${pointId}`);
          return existing.vector as number[];
        } else {
          console.log(`[Cache] MISMATCH (hash или модель изменились) для ${pointId}`);
        }
      }
    } catch (e) {
      // Точка не найдена – идём дальше
    }

    // 2. Вычисляем эмбеддинг
    console.log(`[Cache] MISS для ${pointId}, вычисляем эмбеддинг...`);
    const embedding = await generateEmbedding(text, model_name);

    // 3. Сохраняем (upsert) в Qdrant
    const payload: SegmentPayload = {
      text,
      file_id,
      subject_id,
      theme_id,
      page_start,
      page_end,
      chunk_index,
      model_name,
      hash,
    };
    await this.client.upsert(collectionName, {
      points: [
        {
          id: pointId,
          vector: embedding,
          payload: payload as unknown as Record<string, unknown>,
        },
      ],
    });
    console.log(`[Cache] Сохранён сегмент ${pointId}`);

    return embedding;
  }

  // --------------------------------------------------------------
  // II. Поиск соседей
  // --------------------------------------------------------------
  async searchNeighbors(params: {
    embedding: number[];
    limit: number;
    threshold: number;
    file_id: string;
    chunk_index: number;
    model_name: string;
  }): Promise<Neighbor[]> {
    const { embedding, limit, threshold, file_id, chunk_index, model_name } = params;
    const collectionName = this.getCollectionName(model_name);
    const excludePointId = uuidv5(`${file_id}_${chunk_index}`, UUID_NAMESPACE);

    await this.ensureCollection(model_name, embedding.length);

    const searchResult = await this.client.search(collectionName, {
      vector: embedding,
      limit,
      score_threshold: threshold,
      filter: {
        must_not: [
          {
            key: 'id',
            match: { value: excludePointId },
          },
        ],
      },
      with_vector: true,
      with_payload: true,
    });

    return searchResult.map(point => ({
      embedding: point.vector as number[],
      text: (point.payload as any).text as string,
      file_id: (point.payload as any).file_id as string,
      chunk_index: (point.payload as any).chunk_index as number,
      score: point.score,
    }));
  }

  // --------------------------------------------------------------
  // III. Проверка, кеширован ли документ (все сегменты)
  // --------------------------------------------------------------
  async isDocumentCached(params: {
    file_id: string;
    segments: SegmentToCheck[];
    model_name: string;
  }): Promise<boolean> {
    const { file_id, segments, model_name } = params;
    const collectionName = this.getCollectionName(model_name);

    await this.ensureCollection(model_name);

    for (const seg of segments) {
      const pointId = uuidv5(`${file_id}_${seg.chunk_index}`, UUID_NAMESPACE);
      const expectedHash = this.computeHash(seg.text);
      try {
        const point = await this.client.retrieve(collectionName, {
          ids: [pointId],
          with_payload: true,
        });
        if (point.length === 0) return false;
        const payload = point[0].payload as any;
        if (payload.hash !== expectedHash || payload.model_name !== model_name) {
          return false;
        }
      } catch (e) {
        return false;
      }
    }
    return true;
  }
}