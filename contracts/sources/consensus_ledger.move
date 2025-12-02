module twelve_thrones::consensus_ledger {
    use std::string::{Self, String};
    use sui::object::{Self, UID, ID};
    use sui::tx_context::{Self, TxContext};
    use sui::transfer;

    /// Immutable shared record of a Twelve Thrones consensus event
    struct ConsensusRecord has key {
        id: UID,
        question_hash: vector<u8>,
        /// 0 = unanimous, 1 = strong, 2 = moderate, 3 = severe disagreement
        disagreement_level: u8,
        /// Weighted score as integer (e.g., 8500 = 85.00%)
        weighted_score: u64,
        /// Proof of Arweave archival
        arweave_proof: String,
        /// Timestamp in milliseconds
        timestamp: u64,
    }

    /// Record a completed consensus ritual on-chain
    /// Called immediately after Arweave archival
    public entry fun record_consensus(
        question_hash: vector<u8>,
        weighted_score: u64,
        disagreement_level: u8,
        arweave_proof: vector<u8>,
        ctx: &mut TxContext
    ) {
        let record = ConsensusRecord {
            id: object::new(ctx),
            question_hash,
            weighted_score,
            disagreement_level,
            arweave_proof: string::utf8(arweave_proof),
            timestamp: tx_context::epoch_timestamp_ms(ctx),
        };

        // Make record globally readable and permanent
        transfer::share_object(record);
    }
}
