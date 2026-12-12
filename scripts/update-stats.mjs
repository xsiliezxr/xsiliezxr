// Genera assets/stats.svg con datos reales de la API de GitHub.
// Uso: GITHUB_TOKEN=... node scripts/update-stats.mjs [usuario]
import { writeFileSync } from 'node:fs';

const login = process.argv[2] || process.env.GITHUB_REPOSITORY_OWNER || 'xsiliezxr';
const token = process.env.GITHUB_TOKEN;
if (!token) throw new Error('Falta GITHUB_TOKEN');

const query = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 8, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name } }
        }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-stats' },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
const u = json.data.user;

// Contribuciones de los últimos 12 meses
const cal = u.contributionsCollection.contributionCalendar;
const total = cal.totalContributions;

// Mejor racha del periodo: días seguidos con al menos una contribución
const days = cal.weeks.flatMap(w => w.contributionDays);
let streak = 0, run = 0;
for (const d of days) {
  run = d.contributionCount > 0 ? run + 1 : 0;
  streak = Math.max(streak, run);
}

// Repos públicos propios, estrellas y lenguajes por bytes
const repos = u.repositories.nodes;
const stars = repos.reduce((n, r) => n + r.stargazerCount, 0);
const bytes = {};
for (const r of repos) for (const e of r.languages.edges) bytes[e.node.name] = (bytes[e.node.name] || 0) + e.size;
const sum = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
const top = Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 4);
const topSum = top.reduce((n, [, v]) => n + v, 0);
// Los porcentajes se calculan sobre el total, y la barra muestra solo el top 4
const langs = top.map(([name, v]) => ({ name, pct: Math.round((v / sum) * 100), w: v / topSum }));

const COLORS = ['#FF5B14', '#FFB000', '#FFA474', '#F1EFEC'];
const BAR_X = 488, BAR_W = 380;
let x = BAR_X;
const segs = langs.map((l, k) => {
  const w = Math.round(BAR_W * l.w);
  const seg = { x, w: k === langs.length - 1 ? BAR_X + BAR_W - x : w, c: COLORS[k] };
  x += w;
  return seg;
});
const bar = segs.map((s, k) => {
  const first = k === 0, last = k === segs.length - 1;
  return `<rect x="${s.x}" y="44" width="${s.w}" height="10" fill="${s.c}"${first && last ? ' rx="5"' : ''}/>`;
}).join('');
// Etiquetas con un punto de color; ancho aproximado por caracter
let lx = BAR_X;
const legend = langs.map((l, k) => {
  const label = `${l.name} ${l.pct}%`;
  const out = `<circle cx="${lx + 4}" cy="73" r="4" fill="${COLORS[k]}"/><text x="${lx + 14}" y="77">${label}</text>`;
  lx += 14 + label.length * 6.4 + 16;
  return out;
}).join('');

const fecha = new Date().toLocaleDateString('es-GT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Guatemala' });
const n = v => v.toLocaleString('en-US');

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="110" viewBox="0 0 900 110" font-family="-apple-system,'Segoe UI',Helvetica,Arial,sans-serif" role="img" aria-label="Contribuciones: ${total}. Mejor racha: ${streak} días. Repos: ${u.repositories.totalCount}. Estrellas: ${stars}.">
<rect x="1" y="1" width="898" height="108" rx="14" fill="#141312" stroke="#3A3733" stroke-width="2"/>
<g font-weight="800" font-size="30" fill="#F1EFEC"><text x="32" y="54">${n(total)}</text><text x="162" y="54" fill="#FFC94D">${streak}</text><text x="292" y="54">${u.repositories.totalCount}</text><text x="362" y="54" fill="#FFA474">${stars}</text></g>
<g font-size="11" fill="#C4BFB7" letter-spacing="1"><text x="32" y="76">CONTRIBUCIONES</text><text x="162" y="76">MEJOR RACHA</text><text x="292" y="76">REPOS</text><text x="362" y="76">ESTRELLAS</text></g>
<text x="32" y="96" font-size="10" fill="#8F8A82">últimos 12 meses · actualizado ${fecha}</text>
<line x1="462" y1="20" x2="462" y2="90" stroke="#3A3733" stroke-width="2"/>
<text x="${BAR_X}" y="34" font-size="11" letter-spacing="2" fill="#FF8A4C" font-weight="700">LENGUAJES</text>
<rect x="${BAR_X}" y="44" width="${BAR_W}" height="10" rx="5" fill="#2A2826"/>
<clipPath id="c"><rect x="${BAR_X}" y="44" width="${BAR_W}" height="10" rx="5"/></clipPath>
<g clip-path="url(#c)">${bar}</g>
<g font-size="11.5" fill="#C4BFB7">${legend}</g>
</svg>
`;
writeFileSync(new URL('../assets/stats.svg', import.meta.url), svg);
console.log({ total, streak, repos: u.repositories.totalCount, stars, langs: langs.map(l => `${l.name} ${l.pct}%`) });
