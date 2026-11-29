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
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

const CELL = 10;
const PITCH = 13;
const MONTH_ROW = 16;
const FOOTER = 26;

const query = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionLevel } }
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
const height = MONTH_ROW + gridHeight + FOOTER;
const footerY = MONTH_ROW + gridHeight + 18;
const legendX = width - 28 - (LEVELS.length * PITCH - (PITCH - CELL));

const monthOf = (week) => Number(week.contributionDays[0].date.slice(5, 7)) - 1;
const monthLabels = [];
weeks.forEach((week, column) => {
  if (column > 0 && monthOf(week) === monthOf(weeks[column - 1])) return;
  if (column > weeks.length - 3) return;
  if (monthLabels.length && column - monthLabels.at(-1).column < 3) monthLabels.pop();
  monthLabels.push({ column, month: monthOf(week) });
});

function render(theme) {
  const square = (x, y, level) =>
    `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${theme.cell}" fill-opacity="${OPACITY_BY_LEVEL[level]}"/>`;
  const days = weeks.flatMap((week, column) =>
    week.contributionDays.map((day) => square(column * PITCH, MONTH_ROW + day.weekday * PITCH, day.contributionLevel)),
  );
  const legend = LEVELS.map((level, i) => square(legendX + i * PITCH, footerY - 9, level));
  const months = monthLabels.map(({ column, month }) => `<text x="${column * PITCH}" y="10">${MONTHS[month]}</text>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${totalContributions} contributions in the last year">
<g font-family="${FONT}" font-size="10" fill="${theme.text}">
${months.join("\n")}
<text x="0" y="${footerY}">${totalContributions.toLocaleString("en-US")} contributions in the last year</text>
<text x="${legendX - 6}" y="${footerY}" text-anchor="end">Less</text>
<text x="${width}" y="${footerY}" text-anchor="end">More</text>
</g>
${days.join("\n")}
${legend.join("\n")}
</svg>
`;
}

for (const [name, theme] of Object.entries(THEMES)) {
  fs.writeFileSync(`contributions-${name}.svg`, render(theme));
}
console.log(`${totalContributions} contributions over ${weeks.length} weeks`);
