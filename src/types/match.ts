import type { TimestampISO } from './common';

export type MatchConfidence = 'low' | 'medium' | 'high';

export type MatchStatus = 'suggested' | 'dismissed' | 'claim_started' | 'confirmed';

export interface MatchScoreBreakdown {
  category: number; // 0-100
  name: number; // 0-100
  description: number; // 0-100
  location: number; // 0-100
  date: number; // 0-100
  attributes: number; // 0-100
}

export interface MatchingWeightsConfig {
  category: number;
  name: number;
  description: number;
  location: number;
  date: number;
  attributes: number;
}

export const DEFAULT_MATCHING_WEIGHTS: MatchingWeightsConfig = {
  category: 0.25,
  name: 0.2,
  description: 0.2,
  location: 0.15,
  date: 0.1,
  attributes: 0.1,
};

export interface MatchExplanation {
  signal: keyof MatchScoreBreakdown;
  label: string;
}

/** Rule-based candidate. Never declares two reports automatically identical. */
export interface MatchCandidate {
  id: string;
  lostItemId: string;
  foundItemId: string;
  score: number; // 0-100
  confidence: MatchConfidence;
  breakdown: MatchScoreBreakdown;
  explanations: MatchExplanation[];
  engineVersion: string;
  status: MatchStatus;
  createdAt: TimestampISO;
}
