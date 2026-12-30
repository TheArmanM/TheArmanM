// Generates an animated, theme-adaptive GitHub stats SVG.
// Runs in GitHub Actions every 6 hours; data comes from the GitHub API,
// so numbers, languages, streak and bars always adjust automatically.
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.GITHUB_USER || "TheArmanM";
const TOKEN = process.env.GITHUB_TOKEN || "";

const LANG_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", Python: "#3572A5",
  Java: "#b07219", Dart: "#00B4AB", HTML: "#e34c26", CSS: "#663399",
  PHP: "#4F5D95", Shell: "#89e051", Other: "#8b949e",
};

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "thearmanm-profile-stats",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GraphQL ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

export async function fetchData(user = USER) {
  const data = await gql(
    `query($login:String!){
      user(login:$login){
        followers{totalCount}
        repositories(first:100, ownerAffiliations:OWNER, privacy:PUBLIC){
          totalCount
          nodes{
            stargazerCount
            languages(first:10, orderBy:{field:SIZE,direction:DESC}){
              edges{size node{name}}
            }
          }
        }
        contributionsCollection{
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar{
            totalContributions
            weeks{ contributionDays{ date contributionCount } }
          }
        }
      }
    }`,
    { login: user }
  );
  const u = data.user;
  const repos = u.repositories.nodes;
  const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
  const langSize = {};
  for (const r of repos)
    for (const e of r.languages.edges)
      langSize[e.node.name] = (langSize[e.node.name] || 0) + e.size;
  const totalLang = Object.values(langSize).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(langSize)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, size]) => ({ name, pct: Math.round((size / totalLang) * 1000) / 10 }));

  const days = u.contributionsCollection.contributionCalendar.weeks
    .flatMap((w) => w.contributionDays)
    .sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0, run = 0;
  for (const d of days) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) current++;
    else if (i === days.length - 1) continue; // today may still be empty
    else break;
  }

  return {
    user,
    stars,
    commits: u.contributionsCollection.totalCommitContributions,
    prs: u.contributionsCollection.totalPullRequestContributions,
    issues: u.contributionsCollection.totalIssueContributions,
    repos: u.repositories.totalCount,
    followers: u.followers.totalCount,
    contributions: u.contributionsCollection.contributionCalendar.totalContributions,
    currentStreak: current,
    longestStreak: longest,
    languages,
    updated: new Date().toISOString().slice(0, 10),
  };
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

export function buildSvg(d) {
  const rows = [
    ["⭐", "Total Stars", d.stars],
    ["🔀", "Commits (last year)", d.commits],
    ["🔃", "Pull Requests", d.prs],
    ["🐛", "Issues", d.issues],
    ["📚", "Public Repos", d.repos],
    ["👥", "Followers", d.followers],
  ];
  const rowSvg = rows
    .map(([icon, label, val], i) => {
      const y = 96 + i * 34;
      return `<g class="row" style="animation-delay:${(i * 0.18).toFixed(2)}s">
        <text class="label" x="36" y="${y}">${icon} ${label}</text>
        <text class="num" x="300" y="${y}" text-anchor="end">${val}</text>
      </g>`;
    })
    .join("\n");

  const langSvg = d.languages
    .map((l, i) => {
      const y = 124 + i * 40;
      const color = LANG_COLORS[l.name] || LANG_COLORS.Other;
      const w = Math.max(8, Math.round(l.pct * 2.4));
      return `<g>
        <text class="label" x="380" y="${y - 8}">${esc(l.name)}</text>
        <text class="pct" x="620" y="${y - 8}" text-anchor="end">${l.pct}%</text>
        <rect class="track" x="380" y="${y}" width="240" height="10" rx="5"/>
        <rect class="barfill" x="380" y="${y}" width="${w}" height="10" rx="5" fill="${color}" style="animation-delay:${(i * 0.22).toFixed(2)}s"/>
      </g>`;
    })
    .join("\n");

  const ringPct = Math.min(1, d.currentStreak / 30);
  const circumference = 2 * Math.PI * 44;
  const dash = (ringPct * circumference).toFixed(1);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="340" viewBox="0 0 800 340" role="img" aria-label="Live GitHub stats for ${esc(d.user)}">
  <style>
    .bg{fill:#0d0221}.panel{fill:#1a0533;stroke:#ff2a6d;stroke-opacity:.35}
    .title{font:700 18px 'Courier New',monospace;fill:#ff2a6d;letter-spacing:1px}
    .sub{font:12px 'Courier New',monospace;fill:#8b949e}
    .label{font:14px 'Courier New',monospace;fill:#05d9e8}
    .num{font:700 16px 'Courier New',monospace;fill:#f9f002}
    .pct{font:700 13px 'Courier New',monospace;fill:#e6edf3}
    .big{font:800 34px 'Courier New',monospace;fill:#ffffff}
    .track{fill:#2a1458}
    .row{opacity:0;animation:fadein .7s ease forwards}
    .barfill{transform-origin:left;transform-box:fill-box;animation:grow 1.8s cubic-bezier(.2,.8,.2,1) both}
    .live{fill:#39ff88;animation:blink 1.1s ease-in-out infinite alternate}
    .ring{fill:none;stroke:#ff2a6d;stroke-width:8;stroke-linecap:round;stroke-dasharray:${dash} ${circumference.toFixed(1)};transform:rotate(-90deg);transform-origin:center;transform-box:fill-box;animation:ringpulse 2s ease-in-out infinite alternate;filter:drop-shadow(0 0 7px #ff2a6d)}
    .flame{transform-origin:center;transform-box:fill-box;animation:flame .6s ease-in-out infinite alternate}
    .scan{fill:#05d9e8;opacity:.05;animation:scan 5s linear infinite}
    @keyframes fadein{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
    @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @keyframes blink{from{opacity:.25}to{opacity:1}}
    @keyframes ringpulse{from{stroke-opacity:.65}to{stroke-opacity:1}}
    @keyframes flame{from{transform:scale(.9) rotate(-4deg)}to{transform:scale(1.15) rotate(4deg)}}
    @keyframes scan{from{transform:translateX(-90px)}to{transform:translateX(880px)}}
    @media (prefers-color-scheme: light){
      .bg{fill:#fff5fa}.panel{fill:#ffffff;stroke:#ff2a6d;stroke-opacity:.45}
      .label{fill:#0077b6}.num{fill:#d9046c}.pct{fill:#1a0533}.big{fill:#1a0533}
      .track{fill:#f3d9e8}.sub{fill:#57606a}
    }
  </style>
  <rect class="bg" width="800" height="340" rx="14"/>
  <rect class="scan" width="70" height="340"/>
  <circle class="live" cx="36" cy="34" r="6"/>
  <text class="title" x="52" y="41">LIVE_STATS // ${esc(d.user)}</text>
  <text class="sub" x="764" y="41" text-anchor="end">auto-updated ${d.updated}</text>

  <rect class="panel" x="24" y="58" width="300" height="258" rx="12"/>
  ${rowSvg}

  <rect class="panel" x="344" y="58" width="300" height="258" rx="12"/>
  <text class="title" x="380" y="84" font-size="15">TOP LANGUAGES</text>
  ${langSvg}

  <rect class="panel" x="664" y="58" width="112" height="258" rx="12"/>
  <g transform="translate(720,138)">
    <circle r="44" fill="none" stroke="#2a1458" stroke-width="8"/>
    <circle class="ring" r="44"/>
    <text class="flame" y="-52" text-anchor="middle" font-size="24">🔥</text>
    <text class="big" y="12" text-anchor="middle">${d.currentStreak}</text>
  </g>
  <text class="label" x="720" y="214" text-anchor="middle">day streak</text>
  <text class="num" x="720" y="248" text-anchor="middle">${d.contributions}</text>
  <text class="sub" x="720" y="268" text-anchor="middle">contrib. (1 year)</text>
  <text class="sub" x="720" y="296" text-anchor="middle">best: ${d.longestStreak} days</text>
</svg>
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = await fetchData();
  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/stats-live.svg", buildSvg(data));
  console.log("Generated dist/stats-live.svg", data);
}
