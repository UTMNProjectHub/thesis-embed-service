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
  score: number;
}

export interface SegmentToCheck {
  text: string;
  chunk_index: number;
}