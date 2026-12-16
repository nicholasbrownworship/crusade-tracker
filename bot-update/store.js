// Shared helpers for the organiser commands: storage, publishing to the tracker, names and dates.
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { queueFile, queueSync, queueArmies } = require('./github');

const DIR = path.join(__dirname, 'data');
const ALLIANCES = ['Defenders', 'Invaders', 'Raiders'];
const STRATEGIC = [1, 2, 3]; // Strategic points for winning Phase 1, 2, 3
const RULES = { largeFrom: 1500, small: { won: 3, draw: 2, lost: 1 }, large: { won: 4, draw: 3, lost: 1 } };
const TZ = 'America/Chicago';

// ---------- files ----------
function read(name, fallback) {
  const file = path.join(DIR, name);
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function write(name, value) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, name), JSON.stringify(value, null, 2));
}

// ---------- roster (keyed by Discord ID) ----------
const loadRoster = () => read('roster.json', {});
const saveRoster = (r) => write('roster.json', r);
const nameFor = (id, fallback) => loadRoster()[id]?.name ?? fallback;

// ---------- campaign status (phases, next event, finale, awards) ----------
function loadCampaign() {
  const c = read('campaign.json', {});
  return {
    phases: [0, 1, 2].map((i) => ({
      start: c.phases?.[i]?.start ?? null,
      complete: Boolean(c.phases?.[i]?.complete),
    })),
    nextEvent: c.nextEvent ?? null,
    finaleWinner: c.finaleWinner ?? null,
    awards: c.awards ?? [],
  };
}
const saveCampaign = (c) => write('campaign.json', c);

// ---------- publishing (public files never contain Discord IDs) ----------
function publishRoster() {
  const list = Object.values(loadRoster())
    .map(({ name, alliance, faction }) => ({ name, alliance, faction: faction || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  queueFile('data/roster.json', list, `Update roster (${list.length} players)`);
}
function publishCampaign() {
  const c = loadCampaign();
  queueFile(
    'data/campaign.json',
    {
      phases: c.phases,
      nextEvent: c.nextEvent,
      finaleWinner: c.finaleWinner,
      awards: c.awards.map((a) => ({ player: nameFor(a.id, a.player), title: a.title, note: a.note || '' })),
    },
    'Update campaign status',
  );
}
// Names can change when someone is assigned, so everything that shows a name is republished.
function republishAll() {
  const { loadAll, publicList } = require('./armies');
  publishRoster();
  publishCampaign();
  queueSync(read('matches.json', []));
  queueArmies(publicList(loadAll()));
}

// ---------- standings (same rules as the website) ----------
function phaseOf(iso, c) {
  let idx = 0;
  c.phases.forEach((p, i) => { if (p.start && Date.parse(iso) >= Date.parse(p.start)) idx = i; });
  return idx;
}
function standings(phase, c, roster, matches) {
  const totals = Object.fromEntries(ALLIANCES.map((a) => [a, 0]));
  for (const m of matches) {
    if (m.voided || phaseOf(m.confirmedAt, c) !== phase) continue;
    for (const p of [m.playerA, m.playerB]) {
      const alliance = roster[p.id]?.alliance;
      if (!alliance) continue;
      const result = m.winnerId === null ? 'draw' : m.winnerId === p.id ? 'won' : 'lost';
      totals[alliance] += (m.size >= RULES.largeFrom ? RULES.large : RULES.small)[result];
    }
  }
  return totals;
}

// ---------- dates (the organiser types Central time; the site gets UTC) ----------
function chicagoISO(dateStr, timeStr) {
  const d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dateStr.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!d || !t) return null;
  const [y, mo, day, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  const guess = Date.UTC(y, mo - 1, day, h, mi);
  const check = new Date(guess);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== day || h > 23 || mi > 59) return null;
  const offset = (ts) => {
    const g = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
      }).formatToParts(new Date(ts)).map((p) => [p.type, +p.value]),
    );
    return Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute) - ts;
  };
  let ts = guess - offset(guess);
  ts = guess - offset(ts);
  return new Date(ts).toISOString();
}
const when = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
const shortDate = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, month: 'short', day: 'numeric' });

// ---------- replies ----------
const say = (interaction, content) =>
  interaction.reply({ content: content.slice(0, 1900), flags: MessageFlags.Ephemeral });

function organiserOnly(interaction) {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  say(interaction, `Only the organiser can use /${interaction.commandName}.`);
  return false;
}

module.exports = {
  ALLIANCES, STRATEGIC, read, write, loadRoster, saveRoster, nameFor, loadCampaign, saveCampaign,
  publishRoster, publishCampaign, republishAll, phaseOf, standings, chicagoISO, when, shortDate,
  say, organiserOnly,
};
