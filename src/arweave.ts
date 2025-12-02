import Arweave from "arweave";
import fs from "fs";
import path from "path";
import { ThronConsensusData, ArweaveBundle } from "./types";

const arweave = Arweave.init({
  host: "arweave.net",
  port: 443,
  protocol: "https",
});

export async function archiveConsensusToArweave(
  consensusData: ThronConsensusData
): Promise<string> {
  const bundle: ArweaveBundle = {
    consensus_data: consensusData,
    metadata: {
      created_at: new Date().toISOString(),
      version: "1.0.0",
      system: "twelve-thrones-genesis",
    },
  };

  const data = JSON.stringify(bundle);

  // Load wallet from file
  const walletPath = process.env.ARWEAVE_WALLET_PATH || "./arweave-wallet.json";
  
  if (!fs.existsSync(walletPath)) {
    throw new Error(`Arweave wallet not found at ${walletPath}`);
  }

  const walletData = JSON.parse(fs.readFileSync(walletPath, "utf-8"));

  // Create transaction
  const transaction = await arweave.createTransaction(
    {
      data,
    },
    walletData
  );

  // Add tags for discoverability
  transaction.addTag("Content-Type", "application/json");
  transaction.addTag("System", "twelve-thrones-genesis");
  transaction.addTag("Question-Hash", consensusData.questionHash);
  transaction.addTag("Consensus-Verdict", consensusData.weightedYes > consensusData.weightedNo ? "YES" : "NO");
  transaction.addTag("Disagreement-Severity", consensusData.disagreementSeverity);

  // Sign transaction
  await arweave.transactions.sign(transaction, walletData);

  // Submit
  console.log("Submitting to Arweave...");
  const response = await arweave.transactions.submit(transaction);

  if (response.status === 200) {
    console.log(`✅ Archived to Arweave: https://arweave.net/${transaction.id}`);
    return transaction.id;
  } else {
    throw new Error(`Arweave submission failed: ${response.status}`);
  }
}

export async function retrieveFromArweave(transactionId: string): Promise<ThronConsensusData> {
  const transaction = await arweave.transactions.getData(transactionId, {
    decode: true,
    string: true,
  });

  const bundle: ArweaveBundle = JSON.parse(transaction as string);
  return bundle.consensus_data;
}
