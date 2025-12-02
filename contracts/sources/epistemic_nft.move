module twelve_thrones::epistemic_nft {
    use std::string::{Self, String};
    use sui::object::{Self, UID, ID};
    use sui::tx_context::{Self, TxContext};
    use sui::transfer;
    use sui::url::{Self, Url};
    use sui::display;
    use sui::package;

    /// One-time witness for Display standard
    struct EPISTEMIC_NFT has drop {}

    /// The collectible NFT representing a complete epistemic map
    struct EpistemicNFT has key, store {
        id: UID,
        name: String,
        description: String,
        image_url: Url,
        question_hash: vector<u8>,
        weighted_score: u64,
        disagreement_level: String,
        arweave_data: Url,
        consensus_record_id: ID,
    }

    /// Initialize the NFT collection with proper Display metadata
    fun init(otw: EPISTEMIC_NFT, ctx: &mut TxContext) {
        let publisher = package::claim(otw, ctx);
        let mut display = display::new<EpistemicNFT>(&publisher, ctx);

        // Configure how the NFT appears in wallets
        display::add(&mut display, string::utf8(b"name"), string::utf8(b"Epistemic Map • {weighted_score / 100}.{weighted_score % 100}% Agreement"));
        display::add(&mut display, string::utf8(b"description"), string::utf8(b"Twelve Thrones consensus — {disagreement_level} agreement on truth"));
        display::add(&mut display, string::utf8(b"image_url"), string::utf8(b"{image_url}"));
        display::add(&mut display, string::utf8(b"project_url"), string::utf8(b"{arweave_data}"));

        display::update_version(&mut display);
        transfer::public_transfer(publisher, tx_context::sender(ctx));
        transfer::public_transfer(display, tx_context::sender(ctx));
    }

    /// Mint the final Epistemic Map NFT — the visible artifact of truth-seeking
    public entry fun mint_epistemic_map(
        question_hash: vector<u8>,
        weighted_score: u64,
        disagreement_level: vector<u8>,
        arweave_tx: vector<u8>,
        image_url: vector<u8>,
        consensus_record_id: ID,
        ctx: &mut TxContext
    ) {
        // Convert disagreement level to human-readable string
        let level_str = if (disagreement_level == b"unanimous") {
            string::utf8(b"Unanimous")
        } else if (disagreement_level == b"strong") {
            string::utf8(b"Strong")
        } else if (disagreement_level == b"moderate") {
            string::utf8(b"Moderate")
        } else if (disagreement_level == b"severe") {
            string::utf8(b"Severe")
        } else {
            string::utf8(b"Unknown")
        };

        let nft = EpistemicNFT {
            id: object::new(ctx),
            name: string::utf8(b"Epistemic Map"),
            description: string::utf8(b"Twelve Thrones consensus — disagreement made visible"),
            image_url: url::new_unsafe_from_bytes(image_url),
            question_hash,
            weighted_score,
            disagreement_level: level_str,
            arweave_data: url::new_unsafe_from_bytes(arweave_tx),
            consensus_record_id,
        };

        transfer::public_transfer(nft, tx_context::sender(ctx));
    }
}
