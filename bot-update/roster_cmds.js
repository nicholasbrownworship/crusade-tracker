// /assign, /unassign and /roster: who is in which alliance.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const S = require('./store');

const ORG = PermissionFlagsBits.ManageGuild;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const assign = new SlashCommandBuilder()
  .setName('assign')
  .setDescription('Organiser only: put a player in an alliance (run it again to move them)')
  .setDefaultMemberPermissions(ORG)
  .addUserOption((o) => o.setName('player').setDescription('The player').setRequired(true))
  .addStringOption((o) =>
    o.setName('alliance').setDescription('Their alliance').setRequired(true)
      .addChoices(...S.ALLIANCES.map((a) => ({ name: a, value: a }))),
  )
  .addStringOption((o) => o.setName('faction').setDescription('Their faction, shown on the tracker').setMaxLength(40))
  .addStringOption((o) =>
    o.setName('name').setDescription('How their name appears on the tracker (default: their server nickname)').setMaxLength(40),
  );

const unassign = new SlashCommandBuilder()
  .setName('unassign')
  .setDescription('Organiser only: take a player off the roster')
  .setDefaultMemberPermissions(ORG)
  .addUserOption((o) => o.setName('player').setDescription('The player').setRequired(true));

const roster = new SlashCommandBuilder()
  .setName('roster')
  .setDescription('Organiser only: see who is in each alliance and who has no alliance yet')
  .setDefaultMemberPermissions(ORG);

async function handleAssign(i) {
  const user = i.options.getUser('player', true);
  if (user.bot) return S.say(i, 'Pick a person, not a bot.');
  const alliance = i.options.getString('alliance', true);
  const all = S.loadRoster();
  const prev = all[user.id];
  const name =
    i.options.getString('name')?.trim() || prev?.name || i.options.getMember('player')?.displayName || user.username;
  const faction = i.options.getString('faction')?.trim() ?? prev?.faction ?? '';

  const clash = Object.entries(all).find(([id, r]) => id !== user.id && r.name.toLowerCase() === name.toLowerCase());
  if (clash) return S.say(i, `Someone else is already on the roster as ${clash[1].name}. Use the name option to pick a different name.`);

  all[user.id] = { id: user.id, name, alliance, faction, since: prev?.since ?? new Date().toISOString() };
  S.saveRoster(all);
  S.republishAll();

  const count = Object.values(all).filter((r) => r.alliance === alliance).length;
  const moved = prev && prev.alliance !== alliance ? ` (was ${prev.alliance}; their past games now count for ${alliance})` : '';
  return S.say(i, `${name} is with the ${alliance}${moved}. The ${alliance} have ${plural(count, 'player')}. The tracker will update in a minute.`);
}

async function handleUnassign(i) {
  const user = i.options.getUser('player', true);
  const all = S.loadRoster();
  const entry = all[user.id];
  if (!entry) return S.say(i, 'That player is not on the roster.');
  delete all[user.id];
  S.saveRoster(all);
  S.republishAll();
  return S.say(i, `${entry.name} is off the roster. Their army and games stay on the tracker with no alliance.`);
}

async function handleRoster(i) {
  const all = S.loadRoster();
  const armies = require('./armies').loadAll();
  const lines = S.ALLIANCES.map((a) => {
    const names = Object.values(all).filter((r) => r.alliance === a).map((r) => r.name).sort();
    return `${a} (${names.length}): ${names.join(', ') || 'nobody yet'}`;
  });
  const loose = new Map();
  for (const [id, a] of Object.entries(armies)) if (!all[id]) loose.set(id, a.name);
  for (const m of S.read('matches.json', [])) {
    for (const p of [m.playerA, m.playerB]) if (!all[p.id]) loose.set(p.id, p.name);
  }
  if (loose.size) lines.push(`No alliance yet (${loose.size}): ${[...loose.values()].join(', ')}`);
  return S.say(i, lines.join('\n'));
}

module.exports = {
  commands: [assign, unassign, roster],
  handlers: { assign: handleAssign, unassign: handleUnassign, roster: handleRoster },
};
