// node scripts/stats.mjs <login>   (needs GH_TOKEN) → stats-light.svg, stats-dark.svg
import fs from "node:fs";

const login = process.argv[2];
const token = process.env.GH_TOKEN;
if (!login) throw new Error("usage: node scripts/stats.mjs <login>");
if (!token) throw new Error("GH_TOKEN is not set");

const THEMES = {
  light: { activity: "#8b6cf2", text: "#59636e" },
  dark: { activity: "#b9a2ff", text: "#8b949e" },
};
const OPACITY_BY_LEVEL = {
  NONE: 0.14,
  FIRST_QUARTILE: 0.38,
  SECOND_QUARTILE: 0.58,
  THIRD_QUARTILE: 0.8,
  FOURTH_QUARTILE: 1,
};
const LEVELS = Object.keys(OPACITY_BY_LEVEL);
const LANGUAGE_COLOURS = ["#7c5cf0", "#b9a2ff", "#5f8af7", "#d17ef0", "#f0a6d8", "#c9c2e8"];
const OTHER_COLOUR = "#8b949e";
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const CELL = 10;
const PITCH = 13;
const ROWS = 7;
const FOOTER = 26;
const SECTION_GAP = 14;

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { weekday contributionLevel } }
      }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes { name isArchived languages(first: 20) { edges { size node { name } } } }
    }
  }
}`;

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login } }),
});
if (!response.ok) throw new Error(`GitHub API ${response.status}: ${await response.text()}`);
const body = await response.json();
if (body.errors) throw new Error(JSON.stringify(body.errors));

const { contributionsCollection, repositories } = body.data.user;
const { totalContributions, weeks } = contributionsCollection.contributionCalendar;
if (repositories.totalCount > repositories.nodes.length) throw new Error("more than 100 public repos: paginate");

function languageShares() {
  const projects = repositories.nodes.filter(
    (repo) => !repo.isArchived && repo.name !== login && repo.languages.edges.length > 0,
  );
  const shares = new Map();
  for (const repo of projects) {
    const repoBytes = repo.languages.edges.reduce((sum, edge) => sum + edge.size, 0);
    for (const { size, node } of repo.languages.edges) {
      shares.set(node.name, (shares.get(node.name) ?? 0) + size / repoBytes / projects.length);
    }
  }
  const top = [...shares]
    .sort((a, b) => b[1] - a[1])
    .slice(0, LANGUAGE_COLOURS.length)
    .map(([name, share], i) => ({ name, share, colour: LANGUAGE_COLOURS[i] }));
  const otherShare = 1 - top.reduce((sum, language) => sum + language.share, 0);
  return otherShare > 0.005 ? [...top, { name: "Other", share: otherShare, colour: OTHER_COLOUR }] : top;
}

function blocksPerLanguage(languages, total) {
  const exact = languages.map((language) => language.share * total);
  const blocks = exact.map(Math.floor);
  const leftover = total - blocks.reduce((sum, n) => sum + n, 0);
  const byRemainder = exact.map((_, i) => i).sort((a, b) => exact[b] - blocks[b] - (exact[a] - blocks[a]));
  byRemainder.slice(0, leftover).forEach((i) => blocks[i]++);
  return blocks;
}

const languages = languageShares();
const columns = weeks.length;
const gridWidth = columns * PITCH - (PITCH - CELL);
const gridHeight = ROWS * PITCH - (PITCH - CELL);
const activityFooterY = gridHeight + 18;
const languagesTop = gridHeight + FOOTER + SECTION_GAP;
const languagesFooterY = languagesTop + gridHeight + 18;
const height = languagesTop + gridHeight + FOOTER;
const legendX = gridWidth - 28 - (LEVELS.length * PITCH - (PITCH - CELL));
const languageSlot = gridWidth / languages.length;

const square = (x, y, fill, opacity = 1) =>
  `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${fill}"${opacity === 1 ? "" : ` fill-opacity="${opacity}"`}/>`;

const languageColours = blocksPerLanguage(languages, columns * ROWS).flatMap((count, i) =>
  Array(count).fill(languages[i].colour),
);
const languageBlocks = languageColours.map((colour, i) =>
  square(Math.floor(i / ROWS) * PITCH, languagesTop + (i % ROWS) * PITCH, colour),
);
const languageLegend = languages.map((language, i) => {
  const x = Math.round(i * languageSlot);
  return `${square(x, languagesFooterY - 9, language.colour)}
<text x="${x + CELL + 5}" y="${languagesFooterY}">${language.name} ${Math.round(language.share * 100)}%</text>`;
});

function render(theme) {
  const days = weeks.flatMap((week, column) =>
    week.contributionDays.map((day) =>
      square(column * PITCH, day.weekday * PITCH, theme.activity, OPACITY_BY_LEVEL[day.contributionLevel]),
    ),
  );
  const activityLegend = LEVELS.map((level, i) =>
    square(legendX + i * PITCH, activityFooterY - 9, theme.activity, OPACITY_BY_LEVEL[level]),
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${gridWidth}" height="${height}" viewBox="0 0 ${gridWidth} ${height}" role="img" aria-label="${totalContributions} contributions in the last year; languages: ${languages.map((l) => `${l.name} ${Math.round(l.share * 100)}%`).join(", ")}">
${days.join("\n")}
${activityLegend.join("\n")}
${languageBlocks.join("\n")}
<g font-family="${FONT}" font-size="10" fill="${theme.text}">
<text x="0" y="${activityFooterY}">${totalContributions.toLocaleString("en-US")} contributions in the last year</text>
<text x="${legendX - 6}" y="${activityFooterY}" text-anchor="end">Less</text>
<text x="${gridWidth}" y="${activityFooterY}" text-anchor="end">More</text>
${languageLegend.join("\n")}
</g>
</svg>
`;
}

for (const [name, theme] of Object.entries(THEMES)) {
  fs.writeFileSync(`stats-${name}.svg`, render(theme));
}
console.log(`${totalContributions} contributions; ${languages.map((l) => `${l.name} ${(l.share * 100).toFixed(1)}%`).join(", ")}`);
