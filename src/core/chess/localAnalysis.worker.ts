import { analyseLocally, type LocalAnalysisOptions, type LocalAnalysisResult } from './localAnalysis';

export interface LocalAnalysisRequest {
  id: number;
  fen: string;
  options: LocalAnalysisOptions;
}
export type LocalAnalysisResponse =
  | { id: number; phase: 'progress' | 'done'; result: LocalAnalysisResult }
  | { id: number; phase: 'error' };

self.addEventListener('message', ({ data }: MessageEvent<LocalAnalysisRequest>) => {
  const { id, fen, options } = data;
  try {
    const result = analyseLocally(fen, options, result => {
      self.postMessage({ id, phase: 'progress', result } satisfies LocalAnalysisResponse);
    });
    self.postMessage({ id, phase: 'done', result } satisfies LocalAnalysisResponse);
  } catch {
    self.postMessage({ id, phase: 'error' } satisfies LocalAnalysisResponse);
  }
});
