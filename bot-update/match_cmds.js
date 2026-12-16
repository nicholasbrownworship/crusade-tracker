// /addmatch, /matches and /pending: the match record.
const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const S = require('./store');
const { queueSync } = require('./github');

const ORG = PermissionFlagsBits.ManageGuild;

const addmatch = new SlashCommandBuilder()
  .setName('addmatch')
  .setDescription('Organiser only: record a match the players did not report themselves')
  .setDefaultMemberPermissions(ORG)
  .addUserOption((o) => o.setName('player_a').setDescription('First player').setRequired(true))
  .addUserOption((o) => o.setName('player_b').setDescription('Second player').setRequired(true))
  .addStringOption((o) =>
    o.setName('result').setDescription('Who won').setRequired(true).addChoices(
      { name: 'First player won', value: 'a' },
      { name: 'Second player won', value: 'b' },
      { name: 'Draw', value: 'draw' },
    ),
  )
  .addIntegerOption((o) =>
    o.setName('size').setDescription('Battle size in points').setRequired(true).addChoices(
      { name: '750', value: 750 }, { name: '1000', value: 1000 }, { name: '1500', value: 1500 }, { name: '2000', value: 2000 },
    ),
  )
  .addStringOption((o) => o.setName('mission').setDescription('Mission played').setRequired(true).setMaxLength(100))
  .addStringOption((o) => o.setName('notes').setDescription('A highlight or story beat').setMaxLength(500))
  .addStringOption((o) => o.setName('date').setDescription('When it was played, YYYY-MM-DD, Central time (default: now)'));

const matchesCmd = new SlashCommandBuilder()
  .setName('matches')
  .setDescription('Organiser only: list the latest matches with their numbers')
  .setDefaultMemberPermissions(ORG);

const pendingCmd = new SlashCommandBuilder()
  .setName('pending')
  .setDescription('Organiser only: see reports still waiting for the other player')
  .setDefaultMemberPermissions(ORG)
  .addUserOption((o) => o.setName('clear').setDescription('Throw away every waiting report involving this player'));

async function handleAdd(i) {
  const a = i.options.getUser('player_a', true);
  const b = i.options.getUser('player_b', true);
  if (a.bot || b.bot || a.id === b.id) return S.say(i, 'Pick two different players.');
  const date = i.options.getString('date');
  const at = date ? S.chicagoISO(date, '12:00') : new Date().toISOString();
  if (!at) return S.say(i, 'Write the date as YYYY-MM-DD, for example 2027-02-06.');
  if (Date.parse(at) > Date.now() + 86400000) return S.say(i, 'That date is in the future.');

  const result = i.options.getString('result', true);
  const nm = (opt, u) => i.options.getMember(opt)?.displayName ?? u.username;
  const matches = S.read('matches.json', []);
  const notes = i.options.getString('notes')?.trim();
  const match = {
    id: Math.max(0, ...matches.map((m) => m.id)) + 1,
    confirmedAt: at,
    playerA: { id: a.id, name: nm('player_a', a) },
    playerB: { id: b.id, name: nm('player_b', b) },
    winnerId: result === 'a' ? a.id : result === 'b' ? b.id : null,
    size: i.options.getInteger('size', true),
    missions: [i.options.getString('mission', true).trim()],
    notes: notes ? [notes] : [],
    edits: [{ at: new Date().toISOString(), by: i.user.id, change: 'added by the organiser' }],
  };
  matches.push(match);
  S.write('matches.json', matches);
  queueSync(matches);

  // A leftover report between these two would be stale now.
  const pending = S.read('pending.json', []);
  const left = pending.filter((p) => !((p.reporterId === a.id && p.opponentId === b.id) || (p.reporterId === b.id && p.opponentId === a.id)));
  if (left.length !== pending.length) S.write('pending.json', left);

  const outcome = match.winnerId === null ? 'a draw' : `${S.nameFor(match.winnerId, match.winnerId === a.id ? match.playerA.name : match.playerB.name)} wins`;
  return i.reply({
    content: `Match #${match.id} recorded by the organiser: ${S.nameFor(a.id, match.playerA.name)} vs ${S.nameFor(b.id, match.playerB.name)}, ${match.size} pts, ${outcome}.`,
    allowedMentions: { parse: [] },
  });
}

async function handleMatches(i) {
  const matches = S.read('matches.json', []);
  if (!matches.length) return S.say(i, 'No matches yet.');
  const lines = matches.slice(-15).reverse().map((m) => {
    const who = (p) => S.nameFor(p.id, p.name);
    const out = m.winnerId === null ? 'draw' : `${who(m.winnerId === m.playerA.id ? m.playerA : m.playerB)} won`;
    return `#${m.id} ${who(m.playerA)} vs ${who(m.playerB)}: ${out}, ${m.size} pts, ${S.shortDate(m.confirmedAt)}${m.voided ? ' (voided)' : ''}`;
  });
  return S.say(i, lines.join('\n'));
}

async function handlePending(i) {
  const pending = S.read('pending.json', []);
  const target = i.options.getUser('clear');
  if (target) {
    const left = pending.filter((p) => p.reporterId !== target.id && p.opponentId !== target.id);
    S.write('pending.json', left);
    return S.say(i, `Cleared ${pending.length - left.length} waiting ${pending.length - left.length === 1 ? 'report' : 'reports'} involving that player.`);
  }
  if (!pending.length) return S.say(i, 'No reports are waiting.');
  return S.say(
    i,
    pending.map((p) => `${p.reporterName} reported ${p.result === 'won' ? 'a win' : p.result === 'lost' ? 'a loss' : 'a draw'} against ${p.opponentName}, ${p.size} pts, ${S.shortDate(p.at)}. Waiting for ${p.opponentName}.`).join('\n'),
  );
}

module.exports = {
  commands: [addmatch, matchesCmd, pendingCmd],
  handlers: { addmatch: handleAdd, matches: handleMatches, pending: handlePending },
};
