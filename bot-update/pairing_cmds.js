// /pair and /pairings: announce who plays whom, and see who has not met yet.
// Players in the same alliance never play each other.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const S = require('./store');

const ORG = PermissionFlagsBits.ManageGuild;
const CHANNEL_NAME = 'pairings';

const pair = new SlashCommandBuilder()
  .setName('pair')
  .setDescription('Organiser only: announce a game in the pairings channel and ping both players')
  .setDefaultMemberPermissions(ORG)
  .addUserOption((o) => o.setName('player_a').setDescription('First player').setRequired(true))
  .addUserOption((o) => o.setName('player_b').setDescription('Second player').setRequired(true))
  .addStringOption((o) =>
    o.setName('size').setDescription('Battle size in points').addChoices(
      { name: '750', value: '750' }, { name: '1000', value: '1000' }, { name: '1500', value: '1500' }, { name: '2000', value: '2000' },
    ),
  )
  .addStringOption((o) => o.setName('when').setDescription('When and where, for example Saturday, January 9, table 2').setMaxLength(100))
  .addStringOption((o) => o.setName('note').setDescription('Anything else they should know').setMaxLength(300));

const pairings = new SlashCommandBuilder()
  .setName('pairings')
  .setDescription('Organiser only: see how many games each player has and which opponents in other alliances they have not played yet')
  .setDefaultMemberPermissions(ORG);

async function handlePair(i) {
  const a = i.options.getUser('player_a', true);
  const b = i.options.getUser('player_b', true);
  if (a.bot || b.bot || a.id === b.id) return S.say(i, 'Pick two different players.');

  const roster = S.loadRoster();
  const alA = roster[a.id]?.alliance;
  if (alA && alA === roster[b.id]?.alliance) {
    return S.say(i, `${roster[a.id].name} and ${roster[b.id].name} are both in the ${alA}. Alliances do not play against each other, so pick someone from another alliance.`);
  }

  await i.guild.channels.fetch();
  const channel = i.guild.channels.cache.find((c) => c.name === CHANNEL_NAME && c.isTextBased());
  if (!channel) return S.say(i, `I can't find a text channel named #${CHANNEL_NAME}.`);

  const size = i.options.getString('size');
  const when = i.options.getString('when')?.trim();
  const note = i.options.getString('note')?.trim();
  const lines = [`<@${a.id}> vs <@${b.id}>`];
  if (size) lines.push(`Battle size: ${size} points`);
  if (when) lines.push(`When: ${when}`);
  if (note) lines.push(note);
  lines.push(`After the game, both of you file /report in <#${process.env.REPORT_CHANNEL_ID}>.`);

  try {
    await channel.send({ content: lines.join('\n'), allowedMentions: { users: [a.id, b.id] } });
  } catch (err) {
    console.error('/pair could not post:', err.message);
    return S.say(i, `I couldn't post in #${CHANNEL_NAME}. The bot needs View Channel and Send Messages there.`);
  }

  const met = S.read('matches.json', []).find(
    (m) => !m.voided && [m.playerA.id, m.playerB.id].sort().join() === [a.id, b.id].sort().join(),
  );
  return S.say(
    i,
    `Posted in #${CHANNEL_NAME}.` + (met ? ` Note: they already played each other (Match #${met.id}).` : ''),
  );
}

async function handlePairings(i) {
  const roster = Object.values(S.loadRoster());
  if (roster.length < 2) return S.say(i, 'Assign at least two players first.');
  const matches = S.read('matches.json', []).filter((m) => !m.voided);
  const rows = roster.map((r) => {
    const mine = matches.filter((m) => m.playerA.id === r.id || m.playerB.id === r.id);
    const played = new Set(mine.map((m) => (m.playerA.id === r.id ? m.playerB.id : m.playerA.id)));
    const open = roster.filter((o) => o.id !== r.id && o.alliance !== r.alliance && !played.has(o.id)).map((o) => o.name);
    return { name: r.name, games: mine.length, open };
  }).sort((x, y) => x.games - y.games || x.name.localeCompare(y.name));
  return S.say(
    i,
    rows.map((r) => `${r.name}, ${r.games} ${r.games === 1 ? 'game' : 'games'}: ${r.open.length ? 'not yet played ' + r.open.join(', ') : 'has played everyone outside their alliance'}`).join('\n'),
  );
}

module.exports = { commands: [pair, pairings], handlers: { pair: handlePair, pairings: handlePairings } };
