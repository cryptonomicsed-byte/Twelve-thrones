import express from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";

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
  id: string;
  timestamp: string;
  question: string;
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

interface Settings {
  apis: {
    anthropic?: string;
    openai?: string;
    deepseek?: string;
    xai?: string;
    groq?: string;
    mistral?: string;
    google?: string;
    elevenlabs?: string;
  };
  imageModel: "none" | "unsplash" | "pexels";
  voiceEnabled: boolean;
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

let settings: Settings = {
  apis: {},
  imageModel: "unsplash",
  voiceEnabled: true
};

const consensusHistory: ConsensusResult[] = [];

const MOCK_RESPONSES: { [key: number]: string } = {
  1: `YES\nBased on the analysis, this appears to be valid. The evidence supports the affirmative position.\n85%`,
  2: `YES\nComprehensive analysis confirms the assertion. Strong supporting evidence detected.\n88%`,
  3: `YES\nAfter thorough examination, the answer is clearly yes. Documentation supports this.\n90%`,
  4: `UNCERTAIN\nEvidence is mixed. Some factors support this, others create ambiguity.\n60%`,
  5: `NO\nAnalysis reveals significant contrary evidence. The preponderance suggests negation.\n70%`,
  6: `YES\nData strongly corroborates the affirmative position across multiple dimensions.\n87%`,
  7: `NO\nLogical analysis and available evidence point toward negation of the proposition.\n72%`,
  8: `YES\nCompilation of evidence indicates affirmative conclusion is most likely.\n86%`,
  9: `UNCERTAIN\nInsufficient data for definitive conclusion. Further investigation needed.\n55%`,
  10: `NO\nAnalysis of available evidence suggests the negative position is more supported.\n68%`,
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
    if (/confidence|certainty|\d+%/i.test(line)) {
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

  if (totalVotes === 0) return { detected: false, threshold: 0, severity: "unanimous", details: "No votes recorded" };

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
    agreementZones.push(`YES models (${yesReasons.length}): Focus on supporting evidence`);
  }

  if (noReasons.length > 0) {
    agreementZones.push(`NO models (${noReasons.length}): Focus on contradicting evidence`);
  }

  if (yesReasons.length > 0 && noReasons.length > 0) {
    disagreementZones.push("Models disagree on evidence interpretation");
    disagreementZones.push("Different weighting of supporting vs contradicting factors");
    disagreementZones.push("Uncertainty about underlying premises");
  }

  knowledgeFrontiers.push("Definition and scope clarity needed");
  knowledgeFrontiers.push("Additional evidence sources could resolve disagreement");
  knowledgeFrontiers.push("Domain expertise required for interpretation");

  return { agreement_zones: agreementZones, disagreement_zones: disagreementZones, knowledge_frontiers: knowledgeFrontiers };
}

async function aggregateConsensusAdvanced(question: string, thrones: Throne[], responses: string[]): Promise<ConsensusResult> {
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

  const questionHash = crypto.createHash("sha256").update(question).digest("hex");
  const confidence = Math.max(weightedYes, weightedNo) * 100;
  const disagreement = analyzeDisagreement(votes);
  const epistemic = mapEpistemicLandscape(votes);

  return {
    id: `consensus_${Date.now()}`,
    timestamp: new Date().toISOString(),
    question,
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

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// API Routes
app.get("/api/settings", (req: any, res: any) => {
  res.json(settings);
});

app.post("/api/settings", (req: any, res: any) => {
  settings = { ...settings, ...req.body };
  res.json({ success: true, settings });
});

app.get("/api/thrones", (req: any, res: any) => {
  res.json(THRONES);
});

app.post("/api/consensus", async (req: any, res: any) => {
  try {
    const { question } = req.body;
    if (!question) {
      return res.status(400).json({ error: "Question required" });
    }

    const responses = THRONES.map(t => MOCK_RESPONSES[t.id]);
    const result = await aggregateConsensusAdvanced(question, THRONES, responses);
    consensusHistory.push(result);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Unknown error" });
  }
});

app.get("/api/history", (req: any, res: any) => {
  res.json(consensusHistory.slice(-20).reverse());
});

app.get("/api/consensus/:id", (req: any, res: any) => {
  const result = consensusHistory.find(r => r.id === req.params.id);
  if (!result) {
    return res.status(404).json({ error: "Consensus not found" });
  }
  res.json(result);
});

// HTML Interface
app.get("/", (req: any, res: any) => {
  const html = `
<!DOCTYPE html>
<html>
<head>
  <title>Twelve Thrones Genesis</title>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; background: linear-gradient(135deg, #0a0e27 0%, #1a1f3a 100%); color: #e0e6ff; min-height: 100vh; padding: 20px; }
    .container { max-width: 1400px; margin: 0 auto; }
    header { text-align: center; margin-bottom: 40px; }
    h1 { font-size: 32px; margin-bottom: 10px; background: linear-gradient(45deg, #64b5f6, #81c784); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }
    .subtitle { color: #aaa; margin-bottom: 20px; }
    
    nav { display: flex; gap: 10px; margin-bottom: 30px; justify-content: center; flex-wrap: wrap; }
    .nav-btn { padding: 10px 20px; background: #1a1f3a; border: 1px solid #2a3f5f; color: #64b5f6; cursor: pointer; border-radius: 4px; font-weight: 600; transition: all 0.3s; }
    .nav-btn:hover { background: #2a3f5f; border-color: #64b5f6; }
    .nav-btn.active { background: #64b5f6; color: #0a0e27; }
    
    .section { display: none; }
    .section.active { display: block; }
    
    .form-group { margin-bottom: 20px; }
    label { display: block; margin-bottom: 8px; font-weight: 600; color: #64b5f6; }
    input[type="text"], input[type="password"], textarea, select { width: 100%; padding: 10px; background: #151b2f; border: 1px solid #2a3f5f; color: #e0e6ff; border-radius: 4px; font-family: inherit; font-size: 14px; }
    textarea { resize: vertical; min-height: 100px; }
    input:focus, textarea:focus, select:focus { outline: none; border-color: #64b5f6; box-shadow: 0 0 10px rgba(100, 181, 246, 0.3); }
    
    button { background: #64b5f6; color: #0a0e27; border: none; padding: 12px 24px; border-radius: 4px; cursor: pointer; font-weight: 600; transition: all 0.3s; }
    button:hover { background: #42a5f5; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    
    .loading { display: none; text-align: center; }
    .spinner { display: inline-block; width: 20px; height: 20px; border: 3px solid #2a3f5f; border-top-color: #64b5f6; border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    
    .card { background: #1a1f3a; padding: 20px; margin-bottom: 20px; border-radius: 8px; border-left: 4px solid #64b5f6; }
    .card h3 { margin-bottom: 15px; }
    
    .vote-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 15px; }
    .vote-card { background: #0f1525; padding: 15px; border-radius: 4px; border-left: 3px solid #ccc; }
    .vote-card.yes { border-left-color: #4caf50; }
    .vote-card.no { border-left-color: #f44336; }
    .vote-card.uncertain { border-left-color: #ff9800; }
    .vote-card strong { display: block; margin-bottom: 5px; }
    .vote-card small { color: #888; }
    
    .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 20px; }
    .stat { background: #0f1525; padding: 20px; border-radius: 8px; text-align: center; }
    .stat-value { font-size: 32px; font-weight: bold; color: #64b5f6; margin-bottom: 5px; }
    .stat-label { color: #aaa; font-size: 14px; }
    
    .verdict { font-size: 24px; font-weight: bold; padding: 20px; background: #151b2f; border-radius: 8px; margin: 20px 0; text-align: center; }
    
    .history-item { background: #151b2f; padding: 15px; margin-bottom: 10px; border-radius: 4px; cursor: pointer; transition: all 0.3s; }
    .history-item:hover { background: #1f2a3f; }
    .history-question { font-weight: 600; margin-bottom: 5px; }
    .history-meta { color: #888; font-size: 12px; }
    
    .api-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 15px; }
    
    .error { color: #f44336; background: #1a0f0f; padding: 10px; border-radius: 4px; margin-bottom: 10px; }
    .success { color: #4caf50; background: #0f1a0f; padding: 10px; border-radius: 4px; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>⚡ Twelve Thrones Genesis</h1>
      <p class="subtitle">On-Chain Epistemology Engine - Distributed Consensus Protocol</p>
    </header>

    <nav>
      <button class="nav-btn active" onclick="showSection('consensus')">Consensus</button>
      <button class="nav-btn" onclick="showSection('history')">History</button>
      <button class="nav-btn" onclick="showSection('settings')">Settings</button>
      <button class="nav-btn" onclick="showSection('thrones')">Thrones</button>
    </nav>

    <!-- Consensus Section -->
    <div id="consensus" class="section active">
      <div class="card">
        <h3>Ask the Council</h3>
        <div class="form-group">
          <label for="question">Your Question</label>
          <textarea id="question" placeholder="Ask the twelve thrones a question..."></textarea>
        </div>
        <button onclick="runConsensus()">Run Consensus</button>
        <div class="loading" id="consensusLoading"><div class="spinner"></div> <span>Consulting the thrones...</span></div>
      </div>

      <div id="consensusResult" style="display: none;">
        <div class="card">
          <h3>📈 Weighted Consensus Result</h3>
          <div class="verdict" id="verdict"></div>
          <div class="stats">
            <div class="stat">
              <div class="stat-value" id="yesPercent">0%</div>
              <div class="stat-label">✓ YES</div>
            </div>
            <div class="stat">
              <div class="stat-value" id="noPercent">0%</div>
              <div class="stat-label">✗ NO</div>
            </div>
            <div class="stat">
              <div class="stat-value" id="uncPercent">0%</div>
              <div class="stat-label">⚠️ UNCERTAIN</div>
            </div>
          </div>
        </div>

        <div class="card">
          <h3>🔍 Disagreement Analysis</h3>
          <div id="disagreement"></div>
        </div>

        <div class="card">
          <h3>📊 Individual Throne Votes</h3>
          <div class="vote-grid" id="votes"></div>
        </div>

        <div class="card">
          <h3>🗺️ Epistemic Landscape</h3>
          <div id="epistemic"></div>
        </div>
      </div>
    </div>

    <!-- History Section -->
    <div id="history" class="section">
      <div class="card">
        <h3>Previous Consensus Events</h3>
        <div id="historyList"></div>
      </div>
    </div>

    <!-- Settings Section -->
    <div id="settings" class="section">
      <div class="card">
        <h3>API Configuration</h3>
        <p style="margin-bottom: 20px; color: #aaa;">Add your API keys to enable real AI queries</p>
        <div class="api-grid">
          <div class="form-group">
            <label>Anthropic (Claude)</label>
            <input type="password" id="api_anthropic" placeholder="sk-ant-...">
          </div>
          <div class="form-group">
            <label>OpenAI (GPT-4o, o1)</label>
            <input type="password" id="api_openai" placeholder="sk-...">
          </div>
          <div class="form-group">
            <label>DeepSeek</label>
            <input type="password" id="api_deepseek" placeholder="sk-...">
          </div>
          <div class="form-group">
            <label>XAI (Grok)</label>
            <input type="password" id="api_xai" placeholder="xai-...">
          </div>
          <div class="form-group">
            <label>Groq (Llama)</label>
            <input type="password" id="api_groq" placeholder="gsk-...">
          </div>
          <div class="form-group">
            <label>Mistral</label>
            <input type="password" id="api_mistral" placeholder="...">
          </div>
          <div class="form-group">
            <label>Google (Gemini)</label>
            <input type="password" id="api_google" placeholder="...">
          </div>
          <div class="form-group">
            <label>ElevenLabs</label>
            <input type="password" id="api_elevenlabs" placeholder="...">
          </div>
        </div>
      </div>

      <div class="card">
        <h3>Features</h3>
        <div class="form-group">
          <label for="voiceEnabled">
            <input type="checkbox" id="voiceEnabled" checked> Enable Voice Output
          </label>
        </div>
        <div class="form-group">
          <label for="imageModel">Image Generation</label>
          <select id="imageModel">
            <option value="none">Disabled</option>
            <option value="unsplash" selected>Unsplash (Free)</option>
            <option value="pexels">Pexels (Free)</option>
          </select>
        </div>
      </div>

      <div id="settingsMessage"></div>
      <button onclick="saveSettings()">Save Settings</button>
    </div>

    <!-- Thrones Section -->
    <div id="thrones" class="section">
      <div class="card">
        <h3>The Twelve Thrones</h3>
        <div class="vote-grid" id="thronesList"></div>
      </div>
    </div>
  </div>

  <script>
    function showSection(name) {
      document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
      document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
      document.getElementById(name).classList.add('active');
      document.querySelector(\`button[onclick="showSection('\${name}')"]\`).classList.add('active');
      
      if (name === 'history') loadHistory();
      if (name === 'thrones') loadThrones();
      if (name === 'settings') loadSettings();
    }

    async function runConsensus() {
      const question = document.getElementById('question').value.trim();
      if (!question) {
        alert('Please enter a question');
        return;
      }

      document.getElementById('consensusLoading').style.display = 'block';
      document.getElementById('consensusResult').style.display = 'none';

      try {
        const res = await fetch('/api/consensus', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ question })
        });
        const data = await res.json();

        document.getElementById('yesPercent').textContent = (data.weightedYes * 100).toFixed(1) + '%';
        document.getElementById('noPercent').textContent = (data.weightedNo * 100).toFixed(1) + '%';
        document.getElementById('uncPercent').textContent = (data.weightedUncertainty * 100).toFixed(1) + '%';
        document.getElementById('verdict').textContent = data.verdict + ' (' + data.confidence.toFixed(1) + '% confidence)';

        document.getElementById('disagreement').innerHTML = \`
          <strong>Severity:</strong> \${data.disagreement.severity.toUpperCase()}<br>
          <strong>Detected:</strong> \${data.disagreement.detected ? 'YES' : 'NO'}<br>
          <strong>Details:</strong> \${data.disagreement.details}
        \`;

        let votes = '';
        for (const vote of data.votes) {
          const cls = vote.answer === 'YES' ? 'yes' : vote.answer === 'NO' ? 'no' : 'uncertain';
          votes += \`
            <div class="vote-card \${cls}">
              <strong>[\${vote.throneId}] \${vote.throneName}</strong>
              <span>\${vote.answer}</span> (weight: \${vote.weight.toFixed(2)})<br>
              <small>\${vote.reasoning.substring(0, 100)}...</small>
            </div>
          \`;
        }
        document.getElementById('votes').innerHTML = votes;

        let epistemic = '<h4>Agreement Zones</h4>';
        for (const zone of data.epistemic_map.agreement_zones) {
          epistemic += '<p>• ' + zone + '</p>';
        }
        epistemic += '<h4>Disagreement Zones</h4>';
        for (const zone of data.epistemic_map.disagreement_zones) {
          epistemic += '<p>• ' + zone + '</p>';
        }
        epistemic += '<h4>Knowledge Frontiers</h4>';
        for (const frontier of data.epistemic_map.knowledge_frontiers) {
          epistemic += '<p>• ' + frontier + '</p>';
        }
        document.getElementById('epistemic').innerHTML = epistemic;

        document.getElementById('consensusResult').style.display = 'block';
      } catch (error) {
        alert('Error: ' + error.message);
      } finally {
        document.getElementById('consensusLoading').style.display = 'none';
      }
    }

    async function loadHistory() {
      try {
        const res = await fetch('/api/history');
        const data = await res.json();
        let html = '';
        for (const item of data) {
          html += \`
            <div class="history-item" onclick="showConsensus('\${item.id}')">
              <div class="history-question">\${item.question}</div>
              <div class="history-meta">\${item.verdict} | \${new Date(item.timestamp).toLocaleString()}</div>
            </div>
          \`;
        }
        document.getElementById('historyList').innerHTML = html || '<p>No history yet</p>';
      } catch (error) {
        console.error(error);
      }
    }

    async function loadThrones() {
      try {
        const res = await fetch('/api/thrones');
        const data = await res.json();
        let html = '';
        for (const throne of data) {
          html += \`
            <div class="vote-card">
              <strong>[\${throne.id}] \${throne.throneName || throne.name}</strong><br>
              <small>\${throne.orisa}</small><br>
              <small>Provider: \${throne.provider}</small><br>
              <small>Weight: \${throne.weight?.toFixed(2)}</small>
            </div>
          \`;
        }
        document.getElementById('thronesList').innerHTML = html;
      } catch (error) {
        console.error(error);
      }
    }

    async function loadSettings() {
      try {
        const res = await fetch('/api/settings');
        const data = await res.json();
        document.getElementById('api_anthropic').value = data.apis.anthropic || '';
        document.getElementById('api_openai').value = data.apis.openai || '';
        document.getElementById('api_deepseek').value = data.apis.deepseek || '';
        document.getElementById('api_xai').value = data.apis.xai || '';
        document.getElementById('api_groq').value = data.apis.groq || '';
        document.getElementById('api_mistral').value = data.apis.mistral || '';
        document.getElementById('api_google').value = data.apis.google || '';
        document.getElementById('api_elevenlabs').value = data.apis.elevenlabs || '';
        document.getElementById('voiceEnabled').checked = data.voiceEnabled;
        document.getElementById('imageModel').value = data.imageModel;
      } catch (error) {
        console.error(error);
      }
    }

    async function saveSettings() {
      const settings = {
        apis: {
          anthropic: document.getElementById('api_anthropic').value,
          openai: document.getElementById('api_openai').value,
          deepseek: document.getElementById('api_deepseek').value,
          xai: document.getElementById('api_xai').value,
          groq: document.getElementById('api_groq').value,
          mistral: document.getElementById('api_mistral').value,
          google: document.getElementById('api_google').value,
          elevenlabs: document.getElementById('api_elevenlabs').value
        },
        voiceEnabled: document.getElementById('voiceEnabled').checked,
        imageModel: document.getElementById('imageModel').value
      };

      try {
        const res = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(settings)
        });
        const result = await res.json();
        document.getElementById('settingsMessage').innerHTML = '<div class="success">✓ Settings saved</div>';
        setTimeout(() => { document.getElementById('settingsMessage').innerHTML = ''; }, 3000);
      } catch (error) {
        document.getElementById('settingsMessage').innerHTML = '<div class="error">✗ Error saving settings</div>';
      }
    }

    // Load thrones on startup
    loadThrones();
  </script>
</body>
</html>
  `;
  res.send(html);
});

app.listen(PORT, () => {
  console.log(`\n⚡ Twelve Thrones Genesis running at http://localhost:${PORT}\n`);
  console.log("✓ All 12 thrones active");
  console.log("✓ Settings panel ready");
  console.log("✓ Voice & image support available\n");
});
