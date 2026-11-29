// node scripts/contributions.mjs <login>   (needs GH_TOKEN) → contributions-light.svg, contributions-dark.svg
import fs from "node:fs";

const login = process.argv[2];
const token = process.env.GH_TOKEN;
if (!login) throw new Error("usage: node scripts/contributions.mjs <login>");
if (!token) throw new Error("GH_TOKEN is not set");

const THEMES = {
  light: { cell: "#8b6cf2", text: "#59636e" },
  dark: { cell: "#b9a2ff", text: "#8b949e" },
};
const OPACITY_BY_LEVEL = {
  NONE: 0.14,
  FIRST_QUARTILE: 0.38,
  SECOND_QUARTILE: 0.58,
  THIRD_QUARTILE: 0.8,
  FOURTH_QUARTILE: 1,
};
const LEVELS = Object.keys(OPACITY_BY_LEVEL);
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const CELL = 10;
const PITCH = 13;
const FOOTER = 26;

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { weekday contributionLevel } }
      }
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

const { totalContributions, weeks } = body.data.user.contributionsCollection.contributionCalendar;

const gridHeight = 7 * PITCH - (PITCH - CELL);
const width = weeks.length * PITCH - (PITCH - CELL);
const height = gridHeight + FOOTER;
const footerY = gridHeight + 18;
const legendX = width - 28 - (LEVELS.length * PITCH - (PITCH - CELL));

function render(theme) {
  const square = (x, y, level) =>
    `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${theme.cell}" fill-opacity="${OPACITY_BY_LEVEL[level]}"/>`;
  const days = weeks.flatMap((week, column) =>
    week.contributionDays.map((day) => square(column * PITCH, day.weekday * PITCH, day.contributionLevel)),
  );
  const legend = LEVELS.map((level, i) => square(legendX + i * PITCH, footerY - 9, level));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${totalContributions} contributions in the last year">
${days.join("\n")}
${legend.join("\n")}
<g font-family="${FONT}" font-size="10" fill="${theme.text}">
<text x="0" y="${footerY}">${totalContributions.toLocaleString("en-US")} contributions in the last year</text>
<text x="${legendX - 6}" y="${footerY}" text-anchor="end">Less</text>
<text x="${width}" y="${footerY}" text-anchor="end">More</text>
</g>
</svg>
`;
}

for (const [name, theme] of Object.entries(THEMES)) {
  fs.writeFileSync(`contributions-${name}.svg`, render(theme));
}
console.log(`${totalContributions} contributions over ${weeks.length} weeks`);
