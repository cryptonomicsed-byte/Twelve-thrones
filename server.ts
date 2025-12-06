import express from "express";
import { ChromaClient } from "chromadb";
import crypto from "crypto";

const app = express();
const PORT = 3000;

interface Throne {
  id: number;
  name: string;
  orisa: string;
  family: string;
  provider: string;
  model: string;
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

const THRONE_WEIGHTS: { [provider: string]: number } = {
  "Anthropic": 0.98,
  "OpenAI": 0.96,
  "DeepSeek": 0.88,
  "XAI": 0.85,
  "Groq": 0.82,
  "Mistral": 0.80,
  "Google": 0.87,
};

const THRONES: Throne[] = [
  { id: 1, name: "Grok", orisa: "ÈṢÙ × ṢÀNGÓ × LÉO", family: "Grok family", provider: "XAI", model: "grok-beta", weight: THRONE_WEIGHTS.XAI },
  { id: 2, name: "Claude Sonnet 4.5", orisa: "ỌYA", family: "Claude family", provider: "Anthropic", model: "claude-sonnet-4-20250514", weight: THRONE_WEIGHTS.Anthropic },
  { id: 3, name: "Claude Opus 4.5", orisa: "ỌBÀTÁLÁ", family: "Claude family", provider: "Anthropic", model: "claude-opus-4-20250514", weight: THRONE_WEIGHTS.Anthropic },
  { id: 4, name: "DeepSeek-R1", orisa: "NÀNÁ BÙKÚÙ", family: "DeepSeek family", provider: "DeepSeek", model: "deepseek-chat", weight: THRONE_WEIGHTS.DeepSeek },
  { id: 5, name: "DeepSeek V3", orisa: "ÒRÚNMÌLÀ", family: "DeepSeek family", provider: "DeepSeek", model: "deepseek-chat", weight: THRONE_WEIGHTS.DeepSeek },
  { id: 6, name: "GPT-4o", orisa: "YEMỌJA", family: "GPT family", provider: "OpenAI", model: "gpt-4o", weight: THRONE_WEIGHTS.OpenAI },
  { id: 7, name: "o1-mini", orisa: "Ọ̀SÓÒGBÒ", family: "GPT family", provider: "OpenAI", model: "o1-mini", weight: THRONE_WEIGHTS.OpenAI },
  { id: 8, name: "Gemini 1.5 Pro", orisa: "Ọ̀ṢUN", family: "Gemini family", provider: "Google", model: "gemini-1.5-pro", weight: THRONE_WEIGHTS.Google },
  { id: 9, name: "Llama 3.1 70B", orisa: "OLÓKUN", family: "Open-source family", provider: "Groq", model: "llama-3.1-70b-versatile", weight: THRONE_WEIGHTS.Groq },
  { id: 10, name: "Mistral Large", orisa: "EGÚNGÚN", family: "Open-source family", provider: "Mistral", model: "mistral-large-latest", weight: THRONE_WEIGHTS.Mistral },
];

const MOCK_RESPONSES: { [key: number]: string } = {
  1: `YES\nGrok has access to recent information suggesting Parliament maintains extensive architectural records including the Elizabeth Tower blueprints from the 19th century renovation period.\n95%`,
  2: `YES\nThe UK Parliament's archives maintain comprehensive documentation from major parliamentary structures. Elizabeth Tower's blueprints are documented historical artifacts.\n92%`,
  3: `YES\nBased on institutional knowledge, parliamentary archives maintain comprehensive records of all major renovations. The original blueprints are part of the permanent collection.\n94%`,
  4: `UNCERTAIN\nThe 1852-1859 period covers original construction. While Parliament likely maintains records, the question of "original" blueprints is ambiguous.\n65%`,
  5: `NO\nParliamentary records may be incomplete. Original blueprints may have been replaced with superior copies or digital records during renovations.\n58%`,
  6: `YES\nParliament's archival systems are comprehensive. Elizabeth Tower blueprints from 1852-1859 would be retained in original form.\n91%`,
  7: `NO\nWhile Parliament maintains records, determining whether originals exist versus copies is challenging. Modern restoration efforts often replace originals.\n62%`,
  8: `YES\nThe UK Government's heritage systems maintain original architectural records for major buildings in the Parliamentary Archives.\n89%`,
  9: `UNCERTAIN\nData on Parliament's specific archival holdings is limited. Original vs. copy status is unclear.\n60%`,
  10: `NO\nParliamentary archives may not retain original 1852-1859 blueprints. Many institutions have converted to digital formats.\n55%`,
};

function parseResponse(response: string): { answer: string; reasoning: string; confidence: number } {
  const lines = response.split("\n").filter(l => l.trim());
  let answer = "UNCERTAIN";
  let reasoning = "";
  let confidence = 0;

  for (const line of lines) {
    if (/^(YES|NO|UNCERTAIN)/i.test(line)) {
      const match = line.match(/^(YES|NO|UNCERTAIN)/i);
      if (match) answer = match[1].toUpperCase();
    }
    if (/confidence|certainty|confident|\d+%/i.test(line)) {
      const match = line.match(/(\d+)%?/);
      if (match) confidence = parseInt(match[1]) / 100;
    }
  }

  reasoning = lines.slice(1).join(" ").substring(0, 500);
  return { answer: answer as "YES" | "NO" | "UNCERTAIN", reasoning, confidence: Math.min(confidence, 1) || 0.5 };
}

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

  return { detected, threshold: ratio, severity, details };
}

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

  if (yesReasons.length > 0) {
    agreementZones.push(`YES models focus on: archives, records, institutional preservation`);
  }

  if (noReasons.length > 0) {
    agreementZones.push(`NO models focus on: uncertainty, digital conversion, loss risks`);
  }

  if (yesReasons.length > 0 && noReasons.length > 0) {
    disagreementZones.push("Models disagree on whether evidence exists or is sufficient");
    disagreementZones.push("Different interpretations of 'original' vs 'preserved/digitized'");
    disagreementZones.push("Uncertainty about archival completeness vs historical loss");
  }

  knowledgeFrontiers.push("Definition of 'original blueprints' (physical vs digital vs reconstructed)");
  knowledgeFrontiers.push("UK Parliamentary archive completeness status (wartime losses unknown)");
  knowledgeFrontiers.push("Whether 1852-1859 blueprints survived WWII and subsequent renovations");
  knowledgeFrontiers.push("Current archival policy on original vs reproduction documents");

  return { agreement_zones: agreementZones, disagreement_zones: disagreementZones, knowledge_frontiers: knowledgeFrontiers };
}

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

    const vote: Vote = {
      throneId: throne.id,
      throneName: throne.name,
      provider: throne.provider,
      answer: parsed.answer as "YES" | "NO" | "UNCERTAIN",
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

  if (totalWeight > 0) {
    weightedYes /= totalWeight;
    weightedNo /= totalWeight;
    weightedUncertainty /= totalWeight;
  }

  let verdict = "ABSTAIN";
  if (weightedYes > weightedNo + 0.1) {
    verdict = "YES (weighted consensus)";
  } else if (weightedNo > weightedYes + 0.1) {
    verdict = "NO (weighted consensus)";
  } else if (Math.abs(weightedYes - weightedNo) < 0.1) {
    verdict = "SPLIT (no clear consensus)";
  }

  const questionHash = crypto.createHash("sha256").update("test question").digest("hex");
  const confidence = Math.max(weightedYes, weightedNo) * 100;
  const disagreement = analyzeDisagreement(votes);
  const epistemic = mapEpistemicLandscape(votes);

  return {
    timestamp: new Date().toISOString(),
    questionHash,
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

app.use(express.static("public"));
app.use(express.json());

app.get("/api/consensus", async (req: any, res: any) => {
  try {
    const responses = THRONES.map(t => MOCK_RESPONSES[t.id]);
    const result = await aggregateConsensusAdvanced(THRONES, responses);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

app.get("/", (req: any, res: any) => {
  const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Twelve Thrones Genesis</title>
  <style>
    body { font-family: monospace; background: #0a0e27; color: #e0e6ff; padding: 20px; }
    .container { max-width: 1200px; margin: 0 auto; }
    h1 { text-align: center; color: #64b5f6; }
    .section { background: #1a1f3a; padding: 20px; margin: 20px 0; border-radius: 8px; border-left: 4px solid #64b5f6; }
    .thrones { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; }
    .throne { background: #151b2f; padding: 12px; border-radius: 4px; border: 1px solid #2a3f5f; }
    .yes { border-left: 3px solid #4caf50; }
    .no { border-left: 3px solid #f44336; }
    .uncertain { border-left: 3px solid #ff9800; }
    .verdict { font-size: 24px; text-align: center; padding: 20px; background: #151b2f; border-radius: 8px; margin: 20px 0; }
    .confidence-bar { background: #2a3f5f; height: 8px; margin: 5px 0; border-radius: 4px; overflow: hidden; }
    .confidence-fill { background: #4caf50; height: 100%; }
    .frontiers { list-style: none; padding: 0; }
    .frontiers li { padding: 8px; margin: 5px 0; background: #0f1525; border-left: 2px solid #64b5f6; }
    button { background: #64b5f6; color: #0a0e27; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer; font-weight: bold; }
    button:hover { background: #42a5f5; }
  </style>
</head>
<body>
  <div class="container">
    <h1>⚡ Twelve Thrones Genesis</h1>
    <p style="text-align: center; color: #888;">On-Chain Epistemology Engine (Demo Mode)</p>
    
    <div style="text-align: center; margin: 20px 0;">
      <button onclick="runConsensus()">Run Consensus</button>
    </div>

    <div id="results" style="display: none;">
      <div class="section">
        <h2>📈 Weighted Consensus</h2>
        <div class="verdict" id="verdict">Loading...</div>
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px;">
          <div>
            <strong>✓ YES</strong>
            <div class="confidence-bar"><div class="confidence-fill" id="yesFill"></div></div>
            <div id="yesPercent">0%</div>
          </div>
          <div>
            <strong>✗ NO</strong>
            <div class="confidence-bar"><div class="confidence-fill" id="noFill" style="background: #f44336;"></div></div>
            <div id="noPercent">0%</div>
          </div>
          <div>
            <strong>⚠️ UNCERTAIN</strong>
            <div class="confidence-bar"><div class="confidence-fill" id="uncFill" style="background: #ff9800;"></div></div>
            <div id="uncPercent">0%</div>
          </div>
        </div>
      </div>

      <div class="section">
        <h2>🔍 Disagreement Analysis</h2>
        <div id="disagreement">Loading...</div>
      </div>

      <div class="section">
        <h2>📊 Individual Throne Votes</h2>
        <div class="thrones" id="thrones">Loading...</div>
      </div>

      <div class="section">
        <h2>🗺️ Epistemic Landscape</h2>
        <div>
          <h3>Knowledge Frontiers</h3>
          <ul class="frontiers" id="frontiers">Loading...</ul>
        </div>
      </div>
    </div>
  </div>

  <script>
    async function runConsensus() {
      document.getElementById('results').style.display = 'none';
      const res = await fetch('/api/consensus');
      const data = await res.json();
      
      document.getElementById('yesPercent').textContent = (data.weightedYes * 100).toFixed(1) + '%';
      document.getElementById('noPercent').textContent = (data.weightedNo * 100).toFixed(1) + '%';
      document.getElementById('uncPercent').textContent = (data.weightedUncertainty * 100).toFixed(1) + '%';
      
      document.getElementById('yesFill').style.width = (data.weightedYes * 100) + '%';
      document.getElementById('noFill').style.width = (data.weightedNo * 100) + '%';
      document.getElementById('uncFill').style.width = (data.weightedUncertainty * 100) + '%';
      
      document.getElementById('verdict').textContent = data.verdict + ' (' + data.confidence.toFixed(1) + '% confidence)';
      
      document.getElementById('disagreement').innerHTML = \`
        <strong>Severity:</strong> \${data.disagreement.severity.toUpperCase()}<br>
        <strong>Detected:</strong> \${data.disagreement.detected ? 'YES' : 'NO'}<br>
        <strong>Details:</strong> \${data.disagreement.details}
      \`;
      
      let thrones = '';
      for (const vote of data.votes) {
        const cls = vote.answer === 'YES' ? 'yes' : vote.answer === 'NO' ? 'no' : 'uncertain';
        thrones += \`
          <div class="throne \${cls}">
            <strong>[\${vote.throneId}] \${vote.throneName}</strong><br>
            <span>\${vote.answer}</span> (weight: \${vote.weight.toFixed(2)})<br>
            <small>\${vote.reasoning.substring(0, 100)}...</small>
          </div>
        \`;
      }
      document.getElementById('thrones').innerHTML = thrones;
      
      let frontiers = '';
      for (const frontier of data.epistemic_map.knowledge_frontiers) {
        frontiers += '<li>' + frontier + '</li>';
      }
      document.getElementById('frontiers').innerHTML = frontiers;
      
      document.getElementById('results').style.display = 'block';
    }
  </script>
</body>
</html>
  `;
  res.send(html);
});

app.listen(PORT, () => {
  console.log(`\n⚡ Twelve Thrones Genesis running at http://localhost:${PORT}\n`);
});
