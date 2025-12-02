import { SuiClient, getFullnodeUrl } from "@mysten/sui.js/client";
import { Transaction } from "@mysten/sui.js/transactions";
import { Ed25519Keypair } from "@mysten/sui.js/keypairs/ed25519";
import { SuiRecord, NFTMetadata } from "./types";

const suiClient = new SuiClient({
  url: getFullnodeUrl(process.env.SUI_NETWORK || "testnet"),
});

export async function recordConsensusOnSui(
  record: SuiRecord,
  keypair: Ed25519Keypair
): Promise<string> {
  const tx = new Transaction();

  const packageId = process.env.SUI_PACKAGE_ID || "0x0";

  // Call record_consensus entry function
  tx.moveCall({
    target: `${packageId}::consensus_ledger::record_consensus`,
    arguments: [
      tx.pure(record.question_hash),
      tx.pure(record.weighted_score),
      tx.pure(record.disagreement_level),
      tx.pure(record.arweave_proof),
    ],
  });

  const result = await suiClient.signAndExecuteTransaction({
    signer: keypair,
    transaction: tx,
  });

  console.log(`✅ Recorded on Sui: ${result.digest}`);
  return result.digest;
}

export async function mintEpistemicNFT(
  nft: NFTMetadata,
  consensusRecordId: string,
  keypair: Ed25519Keypair
): Promise<string> {
  const tx = new Transaction();

  const packageId = process.env.SUI_PACKAGE_ID || "0x0";

  // Call mint_epistemic_map entry function
  tx.moveCall({
    target: `${packageId}::epistemic_nft::mint_epistemic_map`,
    arguments: [
      tx.pure(nft.weighted_score),
      tx.pure(nft.disagreement_level),
      tx.pure(nft.arweave_data),
      tx.pure(Buffer.from(nft.image_url)),
      tx.pure(consensusRecordId),
    ],
  });

  const result = await suiClient.signAndExecuteTransaction({
    signer: keypair,
    transaction: tx,
  });

  console.log(`✅ NFT Minted: ${result.digest}`);
  return result.digest;
}

export async function getConsensusRecord(objectId: string): Promise<any> {
  return await suiClient.getObject({
    id: objectId,
    options: { showContent: true },
  });
}
