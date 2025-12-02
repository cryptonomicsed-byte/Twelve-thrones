export interface ThronConsensusData {
  timestamp: string;
  questionHash: string;
  weightedYes: number;
  weightedNo: number;
  disagreementSeverity: "unanimous" | "strong" | "moderate" | "severe";
  confidence: number;
  epistemic_map: {
    agreement_zones: string[];
    disagreement_zones: string[];
    knowledge_frontiers: string[];
  };
}

export interface ArweaveBundle {
  consensus_data: ThronConsensusData;
  metadata: {
    created_at: string;
    version: string;
    system: string;
  };
}

export interface SuiRecord {
  question_hash: string;
  weighted_score: number;
  disagreement_level: number;
  arweave_proof: string;
  timestamp: number;
}

export interface NFTMetadata {
  name: string;
  description: string;
  image_url: string;
  arweave_data: string;
  weighted_score: number;
  disagreement_level: string;
  consensus_record_id: string;
}
