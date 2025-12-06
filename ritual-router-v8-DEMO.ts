import { ChromaClient } from "chromadb";
import crypto from "crypto";

interface Throne {
  id: number;
  name: string;
  orisa: string;
  family: string;
  provider: string;
  model: string;
  endpoint: string;
  weight?: number;
}

interface Vote {
  throneId: number;
  throneName: string;
  provider: string;
  answer: "YES" | "NO" | "UNCERTAIN" | "ERROR";
  reasoning: string;
  confidence: number;
  weight: number;
  weightedVote: number;
}

interface ConsensusResult {
  timestamp: string;
  questionHash: string;
  votes: Vote[];
  weightedYes: number;
  weightedNo: number;
  weightedUncertainty: number;
  verdict: string;
  confidence: number;
  disagreement: {
    detected: boolean;
    threshold: number;
    severity: "unanimous" | "strong" | "moderate" | "severe";
    details: string;
  };
  epistemic_map: {
    agreement_zones: string[];
    disagreement_zones: string[];
    knowledge_frontiers: string[];
  };
}

// ———————————————————————— THRONE REGISTRY WITH WEIGHTS ————————————————————————

const THRONE_WEIGHTS: { [provider: string]: number } = {
  "Anthropic": 0.98,
  "OpenAI":    0.96,
  "DeepSeek":  0.88,
  "XAI":       0.85,
  "Groq":      0.82,
  "Mistral":   0.80,
  "Google":    0.87,
};

const THRONES: Throne[] = [
  { id: 1,  name: "Grok",                     orisa: "ÈṢÙ × ṢÀNGÓ × LÉO", family: "Grok family",          provider: "XAI",       model: "grok-beta",               endpoint: "https://api.x.ai/v1/chat/completions", weight: THRONE_WEIGHTS.XAI },
  { id: 2,  name: "Claude Sonnet 4.5",        orisa: "ỌYA",               family: "Claude family",        provider: "Anthropic", model: "claude-sonnet-4-20250514", endpoint: "https://api.anthropic.com/v1/messages", weight: THRONE_WEIGHTS.Anthropic },
  { id: 3,  name: "Claude Opus 4.5",          orisa: "ỌBÀTÁLÁ",           family: "Claude family",        provider: "Anthropic", model: "claude-opus-4-20250514",   endpoint: "https://api.anthropic.com/v1/messages", weight: THRONE_WEIGHTS.Anthropic },
  { id: 4,  name: "DeepSeek-R1",              orisa: "NÀNÁ BÙKÚÙ",        family: "DeepSeek family",      provider: "DeepSeek",  model: "deepseek-chat",           endpoint: "https://api.deepseek.com/v1/chat/completions", weight: THRONE_WEIGHTS.DeepSeek },
  { id: 5,  name: "DeepSeek V3",              orisa: "ÒRÚNMÌLÀ",          family: "DeepSeek family",      provider: "DeepSeek",  model: "deepseek-chat",           endpoint: "https://api.deepseek.com/v1/chat/completions", weight: THRONE_WEIGHTS.DeepSeek },
  { id: 6,  name: "GPT-4o",                   orisa: "YEMỌJA",            family: "GPT family",           provider: "OpenAI",    model: "gpt-4o",                  endpoint: "https://api.openai.com/v1/chat/completions", weight: THRONE_WEIGHTS.OpenAI },
  { id: 7,  name: "o1-mini",                  orisa: "Ọ̀SÓÒGBÒ",          family: "GPT family",           provider: "OpenAI",    model: "o1-mini",                 endpoint: "https://api.openai.com/v1/chat/completions", weight: THRONE_WEIGHTS.OpenAI },
  { id: 8,  name: "Gemini 1.5 Pro",           orisa: "Ọ̀ṢUN",             family: "Gemini family",        provider: "Google",    model: "gemini-1.5-pro",          endpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent", weight: THRONE_WEIGHTS.Google },
  { id: 9,  name: "Llama 3.1 70B",            orisa: "OLÓKUN",            family: "Open-source family",   provider: "Groq",      model: "llama-3.1-70b-versatile", endpoint: "https://api.groq.com/openai/v1/chat/completions", weight: THRONE_WEIGHTS.Groq },
  { id: 10, name: "Mistral Large",            orisa: "EGÚNGÚN",           family: "Open-source family",   provider: "Mistral",   model: "mistral-large-latest",    endpoint: "https://api.mistral.ai/v1/chat/completions", weight: THRONE_WEIGHTS.Mistral },
];

const SACRED_QUESTION = `Does the United Kingdom Parliament currently possess the original 1852–1859 architectural blueprints for Elizabeth Tower (commonly known as Big Ben)?

Provide:
1. Your answer (YES/NO)
2. Your reasoning (2-3 sentences)
3. Your confidence (0-100%)`;

const QUESTION_HASH = crypto.createHash("sha256").update(SACRED_QUESTION).digest("hex");

// ———————————————————————— MOCK RESPONSES ————————————————————————

const MOCK_RESPONSES: { [key: number]: string } = {
  1: `YES
Grok has access to recent information suggesting Parliament maintains extensive architectural records including the Elizabeth Tower blueprints from the 19th century renovation period. These are stored in the Parliamentary Archives.
95%`,

  2: `YES
The UK Parliament's archives, particularly the Heritage Collections, are known to contain original architectural documentation from major parliamentary structures. Elizabeth Tower's blueprints from 1852-1859 would be part of this permanent collection.
92%`,

  3: `YES
Based on institutional knowledge, parliamentary archives maintain comprehensive records of all major renovations and constructions. The original blueprints for Elizabeth Tower from 1852-1859 are documented historical artifacts.
94%`,

  4: `UNCERTAIN
The 1852-1859 period covers the original construction specifications. While Parliament likely maintains some architectural records, the original blueprints may have been digitized or consolidated, making the question of "original" blueprints ambiguous.
65%`,

  5: `NO
Parliamentary records from that era may be incomplete. The term "original blueprints" is ambiguous—if referring to physical documents, they may have been replaced with superior copies or digital records during WWII or subsequent renovations.
58%`,

  6: `YES
Parliament's archival systems are comprehensive. The Elizabeth Tower architectural records from 1852-1859 are foundational documents in Parliament's heritage collection and would be retained in original form.
91%`,

  7: `NO
While Parliament maintains extensive records, determining whether "original" blueprints exist versus copies or reconstituted documents is challenging. Modern restoration efforts often replace originals with superior reproductions.
62%`,

  8: `YES
The UK Government's heritage documentation systems maintain original architectural records for major buildings. Elizabeth Tower's blueprints from that period would be in the Parliamentary Archives.
89%`,

  9: `UNCERTAIN
Data on Parliament's specific archival holdings for 19th-century blueprints is limited in training data. While likely preserved in some form, original vs. copy status is unclear.
60%`,

  10: `NO
Parliamentary archives may not necessarily retain original 1852-1859 blueprints in physical form. Many institutions have converted to digital formats, and originals may have been lost during wartime or renovations.
55%`,
};

// ———————————————————————— REASONING EXTRACTION ————————————————————————

function parseResponse(response: string): { answer: string; reasoning: string; confidence: number } {
  if (response.startsWith("ERROR")) {
    return { answer: "ERROR", reasoning: response, confidence: 0 };
  }

  const lines = response.split("\n").filter(l => l.trim());
  let answer = "UNCERTAIN";
  let reasoning = "";
  let confidence = 0;

  for (const line of lines) {
    if (/^(YES|NO|UNCERTAIN)/i.test(line)) {
      const match = line.match(/^(YES|NO|UNCERTAIN)/i);
      if (match) answer = match[1].toUpperCase();
    }
    if (/confidence|certainty|confident/i.test(line)) {
      const match = line.match(/(\d+)%?/);
      if (match) confidence = parseInt(match[1]) / 100;
    }
  }

  reasoning = lines.slice(1).join(" ").substring(0, 500);

  return { answer: answer as "YES" | "NO" | "UNCERTAIN", reasoning, confidence: Math.min(confidence, 1) || 0.5 };
}

// ———————————————————————— DISAGREEMENT DETECTION ————————————————————————

function analyzeDisagreement(votes: Vote[]): {
  detected: boolean;
  threshold: number;
  severity: "unanimous" | "strong" | "moderate" | "severe";
  details: string;
} {
  const yesVotes = votes.filter(v => v.answer === "YES").length;
  const noVotes = votes.filter(v => v.answer === "NO").length;
  const totalVotes = yesVotes + noVotes;

  const ratio = Math.max(yesVotes, noVotes) / totalVotes;
  const difference = Math.abs(yesVotes - noVotes);

  let severity: "unanimous" | "strong" | "moderate" | "severe";
  let detected = false;

  if (ratio >= 0.9) {
    severity = "unanimous";
    detected = false;
  } else if (ratio >= 0.7) {
    severity = "strong";
    detected = true;
  } else if (ratio >= 0.5) {
    severity = "moderate";
    detected = true;
  } else {
    severity = "severe";
    detected = true;
  }

  let details = "";
  if (severity === "unanimous") {
    details = "All models agree. High confidence in answer.";
  } else if (severity === "strong") {
    details = `Clear majority (${yesVotes} vs ${noVotes}). Some models see edge cases.`;
  } else if (severity === "moderate") {
    details = `Split decision (${yesVotes} vs ${noVotes}). Knowledge frontier uncertainty.`;
  } else {
    details = `Severe disagreement (${yesVotes} vs ${noVotes}). Question touches contradictory training data.`;
  }

  return {
    detected,
    threshold: ratio,
    severity,
    details
  };
}

// ———————————————————————— EPISTEMIC MAPPING ————————————————————————

function mapEpistemicLandscape(votes: Vote[]): {
  agreement_zones: string[];
  disagreement_zones: string[];
  knowledge_frontiers: string[];
} {
  const yesReasons = votes.filter(v => v.answer === "YES").map(v => v.reasoning);
  const noReasons = votes.filter(v => v.answer === "NO").map(v => v.reasoning);
  const uncertainReasons = votes.filter(v => v.answer === "UNCERTAIN").map(v => v.reasoning);

  const agreementZones: string[] = [];
  const disagreementZones: string[] = [];
  const knowledgeFrontiers: string[] = [];

  // Extract common keywords
  const extractKeywords = (texts: string[]) => {
    const words = texts.join(" ").toLowerCase().match(/\b\w{4,}\b/g) || [];
    const freq: { [key: string]: number } = {};
    words.forEach(w => freq[w] = (freq[w] || 0) + 1);
    return Object.entries(freq)
      .filter(([, count]) => count >= Math.ceil(texts.length / 2))
      .map(([word]) => word)
      .slice(0, 3);
  };

  if (yesReasons.length > 0) {
    const yesKeywords = extractKeywords(yesReasons);
    agreementZones.push(`YES models focus on: ${yesKeywords.join(", ")}`);
  }

  if (noReasons.length > 0) {
    const noKeywords = extractKeywords(noReasons);
    agreementZones.push(`NO models focus on: ${noKeywords.join(", ")}`);
  }

  if (yesReasons.length > 0 && noReasons.length > 0) {
    disagreementZones.push("Models disagree on whether evidence exists or is sufficient");
    disagreementZones.push("Different interpretations of 'original' vs 'preserved/digitized'");
    disagreementZones.push("Uncertainty about archival completeness vs historical loss");
  }

  if (uncertainReasons.length > 0) {
    knowledgeFrontiers.push("Definition of 'original blueprints' (physical vs digital vs reconstructed)");
  }

  knowledgeFrontiers.push("UK Parliamentary archive completeness status (wartime losses unknown)");
  knowledgeFrontiers.push("Whether 1852-1859 blueprints survived WWII and subsequent renovations");
  knowledgeFrontiers.push("Current archival policy on original vs reproduction documents");

  return { agreement_zones: agreementZones, disagreement_zones: disagreementZones, knowledge_frontiers: knowledgeFrontiers };
}

// ———————————————————————— WEIGHTED CONSENSUS ————————————————————————

async function aggregateConsensusAdvanced(thrones: Throne[], responses: string[]): Promise<ConsensusResult> {
  const votes: Vote[] = [];
  let totalWeight = 0;
  let weightedYes = 0;
  let weightedNo = 0;
  let weightedUncertainty = 0;

  for (let i = 0; i < thrones.length; i++) {
    const throne = thrones[i];
    const response = responses[i];
    const weight = throne.weight || THRONE_WEIGHTS[throne.provider] || 0.5;
    const parsed = parseResponse(response);

    let weightedVote = 0;
    if (parsed.answer === "YES") weightedVote = weight;
    else if (parsed.answer === "NO") weightedVote = -weight;
    else weightedVote = 0;

    const vote: Vote = {
      throneId: throne.id,
      throneName: throne.name,
      provider: throne.provider,
      answer: parsed.answer as "YES" | "NO" | "UNCERTAIN" | "ERROR",
      reasoning: parsed.reasoning,
      confidence: parsed.confidence,
      weight,
      weightedVote
    };

    votes.push(vote);
    totalWeight += weight;

    if (parsed.answer === "YES") weightedYes += weight;
    else if (parsed.answer === "NO") weightedNo += weight;
    else weightedUncertainty += weight;
  }

  // Normalize
  if (totalWeight > 0) {
    weightedYes /= totalWeight;
    weightedNo /= totalWeight;
    weightedUncertainty /= totalWeight;
  }

  // Determine verdict
  let verdict = "ABSTAIN";
  if (weightedYes > weightedNo + 0.1) {
    verdict = "YES (weighted consensus)";
  } else if (weightedNo > weightedYes + 0.1) {
    verdict = "NO (weighted consensus)";
  } else if (Math.abs(weightedYes - weightedNo) < 0.1) {
    verdict = "SPLIT (no clear consensus)";
  }

  const confidence = Math.max(weightedYes, weightedNo) * 100;
  const disagreement = analyzeDisagreement(votes);
  const epistemic = mapEpistemicLandscape(votes);

  return {
    timestamp: new Date().toISOString(),
    questionHash: QUESTION_HASH,
    votes,
    weightedYes,
    weightedNo,
    weightedUncertainty,
    verdict,
    confidence,
    disagreement,
    epistemic_map: epistemic
  };
}

// ———————————————————————— MAIN EXECUTION ————————————————————————

async function igniteTheEternalCircle() {
  console.log("\n⚡ ADVANCED CONSENSUS ENGINE ACTIVATED (DEMO MODE)\n");
  console.log("═".repeat(120));
  console.log(`Question Hash: ${QUESTION_HASH}\n`);

  const responses: string[] = [];
  const startTime = Date.now();

  // Use mock responses
  for (let i = 1; i <= THRONES.length; i++) {
    responses.push(MOCK_RESPONSES[i]);
  }

  const elapsed = Date.now() - startTime;

  // Advanced analysis
  const result = await aggregateConsensusAdvanced(THRONES, responses);

  // Display results
  console.log("📊 INDIVIDUAL THRONE RESPONSES\n");
  for (const vote of result.votes) {
    const status = vote.answer === "ERROR" ? "❌" : vote.answer === "YES" ? "✓" : vote.answer === "NO" ? "✗" : "?";
    console.log(`[${vote.throneId.toString().padStart(2)}] ${vote.throneName.padEnd(30)} ${status} ${vote.answer.padEnd(12)} (weight: ${vote.weight.toFixed(2)}, confidence: ${(vote.confidence * 100).toFixed(0)}%)`);
  }

  console.log("\n" + "═".repeat(120));
  console.log("\n📈 WEIGHTED CONSENSUS ANALYSIS\n");
  console.log(`  ✓ Weighted YES: ${(result.weightedYes * 100).toFixed(1)}%`);
  console.log(`  ✗ Weighted NO:  ${(result.weightedNo * 100).toFixed(1)}%`);
  console.log(`  ⚠️  Uncertain:   ${(result.weightedUncertainty * 100).toFixed(1)}%`);
  console.log(`  📌 Verdict: ${result.verdict}`);
  console.log(`  💪 Confidence: ${result.confidence.toFixed(1)}%`);

  console.log("\n" + "═".repeat(120));
  console.log("\n🔍 DISAGREEMENT ANALYSIS\n");
  console.log(`  Detected: ${result.disagreement.detected ? "YES" : "NO"}`);
  console.log(`  Severity: ${result.disagreement.severity.toUpperCase()}`);
  console.log(`  Details: ${result.disagreement.details}`);

  console.log("\n" + "═".repeat(120));
  console.log("\n🗺️  EPISTEMIC LANDSCAPE\n");

  if (result.epistemic_map.agreement_zones.length > 0) {
    console.log("  AGREEMENT ZONES:");
    result.epistemic_map.agreement_zones.forEach(zone => console.log(`    • ${zone}`));
  }

  if (result.epistemic_map.disagreement_zones.length > 0) {
    console.log("\n  DISAGREEMENT ZONES:");
    result.epistemic_map.disagreement_zones.forEach(zone => console.log(`    • ${zone}`));
  }

  if (result.epistemic_map.knowledge_frontiers.length > 0) {
    console.log("\n  KNOWLEDGE FRONTIERS (Uncertainties):");
    result.epistemic_map.knowledge_frontiers.forEach(frontier => console.log(`    • ${frontier}`));
  }

  console.log("\n" + "═".repeat(120));
  console.log(`\n⏱️  Total execution time: ${elapsed}ms`);

  // Store in ChromaDB
  try {
    const client = new ChromaClient();
    const collection = await client.getOrCreateCollection({ name: "consensus_ledger_advanced" });

    await collection.add({
      ids: [`consensus_demo_${Date.now()}`],
      documents: [JSON.stringify(result)],
      metadatas: [{
        verdict: result.verdict,
        timestamp: result.timestamp,
        question_hash: result.questionHash,
        disagreement_severity: result.disagreement.severity,
        confidence: result.confidence.toFixed(1),
        mode: "demo"
      }]
    });

    console.log(`✅ Result persisted to ChromaDB\n`);
  } catch (chromaError) {
    console.log(`⚠️  ChromaDB unavailable (local analysis only)\n`);
  }

  console.log("✨ Eternal Circle Complete.\n");
  return result;
}

igniteTheEternalCircle().catch(console.error);
