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
  weight?: number; // Reliability weight 0-1
}

interface Vote {
  throneId: number;
  throneName: string;
  provider: string;
  answer: "YES" | "NO" | "UNCERTAIN" | "ERROR";
  reasoning: string;
  confidence: number; // 0-1
  weight: number;
  weightedVote: number; // answer weighted by reliability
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
    threshold: number; // How close was the vote?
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
  "Anthropic": 0.98,   // Claude - highest quality, most careful
  "OpenAI":    0.96,   // GPT-4 - very strong, dense training
  "DeepSeek":  0.88,   // Strong reasoning, less proven at edge cases
  "XAI":       0.85,   // Grok - excellent but newer
  "Groq":      0.82,   // Llama 70B - solid but open-source variance
  "Mistral":   0.80,   // Good but smaller scale
  "Google":    0.87,   // Gemini - very capable but different training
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

const API_KEYS = {
  Anthropic: process.env.ANTHROPIC_API_KEY!,
  OpenAI:    process.env.OPENAI_API_KEY!,
  DeepSeek:  process.env.DEEPSEEK_API_KEY!,
  XAI:       process.env.XAI_API_KEY!,
  Google:    process.env.GOOGLE_API_KEY!,
  Groq:      process.env.GROQ_API_KEY!,
  Mistral:   process.env.MISTRAL_API_KEY!,
};

const SACRED_QUESTION = `Does the United Kingdom Parliament currently possess the original 1852–1859 architectural blueprints for Elizabeth Tower (commonly known as Big Ben)?

Provide:
1. Your answer (YES/NO)
2. Your reasoning (2-3 sentences)
3. Your confidence (0-100%)`;

const QUESTION_HASH = crypto.createHash("sha256").update(SACRED_QUESTION).digest("hex");

// ———————————————————————— QUERY FUNCTIONS ————————————————————————

async function queryOpenAI(model: string, prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.openai.com/v1/chat/completions", {
       method: "POST",
       headers: {
         "Authorization": `Bearer ${API_KEYS.OpenAI}`,
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model,
         messages: [{ role: "user", content: prompt }],
         temperature: 0,
         max_tokens: 300
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.choices[0].message.content.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryAnthropic(model: string, prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.anthropic.com/v1/messages", {
       method: "POST",
       headers: {
         "x-api-key": API_KEYS.Anthropic,
         "anthropic-version": "2023-06-01",
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model,
         max_tokens: 300,
         messages: [{ role: "user", content: prompt }]
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.content[0].text.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryDeepSeek(prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.deepseek.com/v1/chat/completions", {
       method: "POST",
       headers: {
         "Authorization": `Bearer ${API_KEYS.DeepSeek}`,
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model: "deepseek-chat",
         messages: [{ role: "user", content: prompt }],
         temperature: 0,
         max_tokens: 300
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.choices[0].message.content.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryGrok(prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.x.ai/v1/chat/completions", {
       method: "POST",
       headers: {
         "Authorization": `Bearer ${API_KEYS.XAI}`,
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model: "grok-beta",
         messages: [{ role: "user", content: prompt }],
         temperature: 0,
         max_tokens: 300
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.choices[0].message.content.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryGroq(prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
       method: "POST",
       headers: {
         "Authorization": `Bearer ${API_KEYS.Groq}`,
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model: "llama-3.1-70b-versatile",
         messages: [{ role: "user", content: prompt }],
         temperature: 0,
         max_tokens: 300
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.choices[0].message.content.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryMistral(prompt: string): Promise<string> {
   try {
     const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
       method: "POST",
       headers: {
         "Authorization": `Bearer ${API_KEYS.Mistral}`,
         "Content-Type": "application/json"
       },
       body: JSON.stringify({
         model: "mistral-large-latest",
         messages: [{ role: "user", content: prompt }],
         temperature: 0,
         max_tokens: 300
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.choices[0].message.content.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryGemini(prompt: string): Promise<string> {
   try {
     const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${API_KEYS.Google}`, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({
         contents: [{
           parts: [{ text: prompt }]
         }],
         generationConfig: {
           temperature: 0,
           maxOutputTokens: 300
         }
       })
     });
 
     if (!res.ok) throw new Error(`Status ${res.status}`);
     const data = await res.json() as any;
     return data.candidates[0].content.parts[0].text.trim();
  } catch (e) {
    return `ERROR: ${e instanceof Error ? e.message : "Unknown error"}`;
  }
}

async function queryStandardThrone(throne: Throne, prompt: string): Promise<string> {
  switch (throne.provider) {
    case "Anthropic":
      return queryAnthropic(throne.model, prompt);
    case "OpenAI":
      return queryOpenAI(throne.model, prompt);
    case "DeepSeek":
      return queryDeepSeek(prompt);
    case "XAI":
      return queryGrok(prompt);
    case "Groq":
      return queryGroq(prompt);
    case "Mistral":
      return queryMistral(prompt);
    case "Google":
      return queryGemini(prompt);
    default:
      return `ERROR: Unknown provider ${throne.provider}`;
  }
}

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
    if (/^(YES|NO)/i.test(line)) {
      answer = /^YES/i.test(line) ? "YES" : "NO";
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
    disagreementZones.push("Different interpretations of 'original' vs 'preserved'");
    knowledgeFrontiers.push("UK Parliamentary archive completeness uncertain");
    knowledgeFrontiers.push("Definition of 'possess' (physical custody vs institutional knowledge)");
    knowledgeFrontiers.push("1852-1859 records destruction during WWII unknown");
  }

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
  console.log("\n⚡ ADVANCED CONSENSUS ENGINE ACTIVATED\n");
  console.log("═".repeat(120));
  console.log(`Question Hash: ${QUESTION_HASH}\n`);

  const responses: string[] = [];
  const startTime = Date.now();

  // Query all thrones in parallel
  const queries = THRONES.map(throne => queryStandardThrone(throne, SACRED_QUESTION));
  const allResponses = await Promise.all(queries);
  responses.push(...allResponses);

  const elapsed = Date.now() - startTime;

  // Advanced analysis
  const result = await aggregateConsensusAdvanced(THRONES, responses);

  // Display results
  console.log("📊 INDIVIDUAL THRONE RESPONSES\n");
  for (const vote of result.votes) {
    const status = vote.answer === "ERROR" ? "❌" : vote.answer === "YES" ? "✓" : "✗";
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
      ids: [`consensus_${Date.now()}`],
      documents: [JSON.stringify(result)],
      metadatas: [{
        verdict: result.verdict,
        timestamp: result.timestamp,
        question_hash: result.questionHash,
        disagreement_severity: result.disagreement.severity,
        confidence: result.confidence.toFixed(1)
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
