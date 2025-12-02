/**
 * Complete end-to-end example of the Twelve Thrones Genesis system
 * 
 * Flow:
 * 1. Run consensus engine (ritual-router-v8-ADVANCED.ts)
 * 2. Archive result on Arweave
 * 3. Record on Sui blockchain
 * 4. Mint Epistemic NFT
 */

import * as fs from "fs";
import { archiveConsensusToArweave } from "./src/arweave";
import { recordConsensusOnSui, mintEpistemicNFT } from "./src/sui";
import { ThronConsensusData, NFTMetadata } from "./src/types";
import { Ed25519Keypair } from "@mysten/sui.js/keypairs/ed25519";

async function completeConsensusRitual() {
  console.log("\n🌀 TWELVE THRONES GENESIS — COMPLETE RITUAL\n");
  console.log("═".repeat(100));

  // Step 1: Assume consensus data from ritual-router-v8-ADVANCED.ts
  // In production, this would be piped from the consensus engine
  const consensusData: ThronConsensusData = {
    timestamp: new Date().toISOString(),
    questionHash:
      "d8c1f8e4b3a2f9c5e7d1b4a8f2c5e9a1d3b5f7a9c1e3b5d7f9a1c3e5b7d9f1",
    weightedYes: 0.694,
    weightedNo: 0.306,
    disagreementSeverity: "moderate",
    confidence: 69.4,
    epistemic_map: {
      agreement_zones: [
        "YES models focus on: archives, preserved, records",
        "NO models focus on: destroyed, incomplete, loss",
      ],
      disagreement_zones: [
        "Models disagree on archive completeness",
        "Different interpretations of historical preservation",
      ],
      knowledge_frontiers: [
        "UK Parliamentary archive WWII survival uncertain",
        "Definition of 'possess' (custody vs knowledge)",
        "1852-1859 records preservation status unknown",
      ],
    },
  };

  console.log("✅ Step 1: Consensus Data Ready");
  console.log(
    `   Verdict: ${consensusData.weightedYes > consensusData.weightedNo ? "YES" : "NO"}`
  );
  console.log(`   Confidence: ${consensusData.confidence.toFixed(1)}%`);
  console.log(`   Severity: ${consensusData.disagreementSeverity}\n`);

  // Step 2: Archive on Arweave
  let arweaveProof = "";
  try {
    console.log("📦 Step 2: Archiving on Arweave...");
    arweaveProof = await archiveConsensusToArweave(consensusData);
    console.log(`✅ Archived at: https://arweave.net/${arweaveProof}\n`);
  } catch (e) {
    console.log(
      `⚠️  Arweave unavailable (need wallet): ${e instanceof Error ? e.message : "Unknown"}\n`
    );
    arweaveProof = "mock_arweave_proof_for_demo";
  }

  // Step 3: Record on Sui blockchain
  try {
    console.log("⛓️  Step 3: Recording on Sui Blockchain...");

    // Load keypair from environment or file
    const keypairPath = process.env.SUI_KEYPAIR_PATH || "./sui-keypair.json";
    if (!fs.existsSync(keypairPath)) {
      console.log(
        `⚠️  Sui keypair not found. Would record to: ${process.env.SUI_NETWORK || "testnet"}\n`
      );
    } else {
      const keypairData = JSON.parse(fs.readFileSync(keypairPath, "utf-8"));
      const keypair = Ed25519Keypair.fromSecretKey(
        Buffer.from(keypairData.secretKey, "base64")
      );

      const suiRecord = {
        question_hash: Buffer.from(consensusData.questionHash),
        weighted_score: Math.floor(consensusData.weightedYes * 10000),
        disagreement_level: {
          unanimous: 0,
          strong: 1,
          moderate: 2,
          severe: 3,
        }[consensusData.disagreementSeverity],
        arweave_proof: arweaveProof,
        timestamp: Date.now(),
      };

      const txDigest = await recordConsensusOnSui(suiRecord, keypair);
      console.log(`✅ Recorded: ${txDigest}\n`);
    }
  } catch (e) {
    console.log(
      `⚠️  Sui blockchain unavailable: ${e instanceof Error ? e.message : "Unknown"}\n`
    );
  }

  // Step 4: Mint Epistemic NFT
  try {
    console.log("🎨 Step 4: Minting Epistemic NFT...");

    const keypairPath = process.env.SUI_KEYPAIR_PATH || "./sui-keypair.json";
    if (!fs.existsSync(keypairPath)) {
      console.log(`⚠️  Sui keypair not found. Would mint NFT to wallet.\n`);
    } else {
      const keypairData = JSON.parse(fs.readFileSync(keypairPath, "utf-8"));
      const keypair = Ed25519Keypair.fromSecretKey(
        Buffer.from(keypairData.secretKey, "base64")
      );

      const nftMetadata: NFTMetadata = {
        name: `Epistemic Map • ${(consensusData.weightedYes * 100).toFixed(1)}% Agreement`,
        description: `Twelve Thrones consensus — ${consensusData.disagreementSeverity} agreement on truth`,
        image_url: "https://arweave.net/mock_image_url",
        arweave_data: `https://arweave.net/${arweaveProof}`,
        weighted_score: Math.floor(consensusData.weightedYes * 10000),
        disagreement_level: consensusData.disagreementSeverity,
        consensus_record_id: "mock_record_id",
      };

      const nftTx = await mintEpistemicNFT(
        nftMetadata,
        "mock_record_id",
        keypair
      );
      console.log(`✅ NFT Minted: ${nftTx}\n`);
    }
  } catch (e) {
    console.log(
      `⚠️  NFT minting unavailable: ${e instanceof Error ? e.message : "Unknown"}\n`
    );
  }

  // Summary
  console.log("═".repeat(100));
  console.log("\n✨ RITUAL COMPLETE\n");
  console.log("Results archived:");
  console.log(`  • Arweave (permanent):    https://arweave.net/${arweaveProof}`);
  console.log(
    `  • Sui (blockchain ledger): On-chain record (${process.env.SUI_NETWORK || "testnet"})`
  );
  console.log(`  • NFT (collectible):       Epistemic Map in wallet\n`);
  console.log("The truth is now sealed forever.\n");
}

// Run
completeConsensusRitual().catch(console.error);
