import axios from 'axios';

const PYTHON_SERVICE_URL = process.env.EMBEDDING_API_URL || 'http://localhost:8000';

export async function generateEmbedding(text: string, modelName?: string): Promise<number[]> {
  try {
    const response = await axios.post(`${PYTHON_SERVICE_URL}/v1/embeddings`, {
      text,
    });
    // Проверяем, что ответ содержит поле embedding
    if (!response.data || !Array.isArray(response.data.embedding)) {
      throw new Error('Неверный формат ответа от сервиса эмбеддингов');
    }
    return response.data.embedding;
  } catch (error) {
    console.error('Ошибка получения эмбеддинга:', error);
    throw new Error('Не удалось получить эмбеддинг');
  }
}