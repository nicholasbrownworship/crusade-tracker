// /phase, /event, /award and /finale: the state of the war itself.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const S = require('./store');

const ORG = PermissionFlagsBits.ManageGuild;

const phase = new SlashCommandBuilder()
  .setName('phase')
  .setDescription('Organiser only: start a phase, or mark one complete so Strategic points are awarded')
  .setDefaultMemberPermissions(ORG)
  .addIntegerOption((o) =>
    o.setName('phase').setDescription('Which phase').setRequired(true)
      .addChoices({ name: 'Phase 1', value: 1 }, { name: 'Phase 2', value: 2 }, { name: 'Phase 3', value: 3 }),
  )
  .addStringOption((o) =>
    o.setName('action').setDescription('What to do').setRequired(true).addChoices(
      { name: 'Start it (games confirmed from then on count toward it)', value: 'start' },
      { name: 'Mark it complete (awards Strategic points)', value: 'complete' },
      { name: 'Reopen it', value: 'reopen' },
    ),
  )
  .addStringOption((o) => o.setName('date').setDescription('For Start: the date as YYYY-MM-DD, Central time (default: right now)'));

const event = new SlashCommandBuilder()
  .setName('event')
  .setDescription('Organiser only: set or clear the countdown shown at the top of the tracker')
  .setDefaultMemberPermissions(ORG)
  .addSubcommand((s) =>
    s.setName('set').setDescription('Set the next event')
      .addStringOption((o) => o.setName('name').setDescription('What it is, for example Session 0').setRequired(true).setMaxLength(60))
      .addStringOption((o) => o.setName('date').setDescription('The date as YYYY-MM-DD, Central time').setRequired(true))
      .addStringOption((o) => o.setName('time').setDescription('Start time as HH:MM, 24-hour, Central time (default 12:00)')),
  )
  .addSubcommand((s) => s.setName('clear').setDescription('Remove the countdown'));

const award = new SlashCommandBuilder()
  .setName('award')
  .setDescription('Organiser only: give or take back a painting or sportsmanship award')
  .setDefaultMemberPermissions(ORG)
  .addSubcommand((s) =>
    s.setName('give').setDescription('Give an award')
      .addUserOption((o) => o.setName('player').setDescription('The winner').setRequired(true))
      .addStringOption((o) => o.setName('title').setDescription('For example Best Painted').setRequired(true).setMaxLength(60))
      .addStringOption((o) => o.setName('note').setDescription('A line about why').setMaxLength(120)),
  )
  .addSubcommand((s) =>
    s.setName('remove').setDescription('Take an award back')
      .addUserOption((o) => o.setName('player').setDescription('The player').setRequired(true))
      .addStringOption((o) => o.setName('title').setDescription('The award title').setRequired(true).setMaxLength(60)),
  );

const finale = new SlashCommandBuilder()
  .setName('finale')
  .setDescription('Organiser only: record which alliance won the finale')
  .setDefaultMemberPermissions(ORG)
  .addStringOption((o) =>
    o.setName('winner').setDescription('The winning alliance').setRequired(true).addChoices(
      ...S.ALLIANCES.map((a) => ({ name: a, value: a })),
      { name: 'Not decided (clear it)', value: 'none' },
    ),
  );

async function handlePhase(i) {
  const n = i.options.getInteger('phase', true);
  const idx = n - 1;
  const action = i.options.getString('action', true);
  const c = S.loadCampaign();
  const p = c.phases[idx];
  let msg;

  if (action === 'start') {
    const date = i.options.getString('date');
    const iso = date ? S.chicagoISO(date, '00:00') : new Date().toISOString();
    if (!iso) return S.say(i, 'Write the date as YYYY-MM-DD, for example 2027-02-06.');
    const before = c.phases[idx - 1]?.start;
    const after = c.phases[idx + 1]?.start;
    if (before && Date.parse(iso) <= Date.parse(before)) {
      return S.say(i, `Phase ${n} has to start after Phase ${n - 1}, which starts ${S.when(before)}.`);
    }
    if (after && Date.parse(iso) >= Date.parse(after)) {
      return S.say(i, `Phase ${n} has to start before Phase ${n + 1}, which starts ${S.when(after)}.`);
    }
    p.start = iso;
    msg = `Phase ${n} starts ${S.when(iso)}. Games confirmed from then on count toward it.`;
    if (idx > 0 && !c.phases[idx - 1].complete) {
      msg += ` Phase ${n - 1} is not marked complete, so its Strategic points have not been awarded. Use /phase when it is finished.`;
    }
  } else if (action === 'complete') {
    if (p.complete) return S.say(i, `Phase ${n} is already complete.`);
    if (idx > 0 && !p.start) return S.say(i, `Phase ${n} has not started. Start it first with /phase.`);
    p.complete = true;
    const t = S.standings(idx, c, S.loadRoster(), S.read('matches.json', []));
    const top = Math.max(...Object.values(t));
    const leaders = S.ALLIANCES.filter((a) => t[a] === top);
    let result;
    if (top === 0) result = 'No alliance has points, so no Strategic points are awarded.';
    else if (leaders.length > 1) result = `${leaders.join(' and ')} are tied, so no Strategic points are awarded for this phase.`;
    else result = `The ${leaders[0]} earn ${S.STRATEGIC[idx]} Strategic ${S.STRATEGIC[idx] === 1 ? 'point' : 'points'}.`;
    msg = `Phase ${n} is complete. Campaign points: ${S.ALLIANCES.map((a) => `${a} ${t[a]}`).join(', ')}. ${result}`;
  } else {
    if (!p.complete) return S.say(i, `Phase ${n} is not marked complete.`);
    p.complete = false;
    msg = `Phase ${n} is open again. Its Strategic points are withdrawn until you mark it complete.`;
  }

  S.saveCampaign(c);
  S.publishCampaign();
  return S.say(i, `${msg} The tracker will update in a minute.`);
}

async function handleEvent(i) {
  const c = S.loadCampaign();
  if (i.options.getSubcommand() === 'clear') {
    c.nextEvent = null;
    S.saveCampaign(c);
    S.publishCampaign();
    return S.say(i, 'The countdown is removed.');
  }
  const name = i.options.getString('name', true).trim();
  const iso = S.chicagoISO(i.options.getString('date', true), i.options.getString('time') ?? '12:00');
  if (!iso) return S.say(i, 'Write the date as YYYY-MM-DD and the time as HH:MM, for example 2027-01-09 and 12:00.');
  if (Date.parse(iso) < Date.now()) return S.say(i, 'That time has already passed.');
  c.nextEvent = { label: name, date: iso };
  S.saveCampaign(c);
  S.publishCampaign();
  return S.say(i, `The tracker now counts down to ${name}, ${S.when(iso)}.`);
}

async function handleAward(i) {
  const c = S.loadCampaign();
  const user = i.options.getUser('player', true);
  const title = i.options.getString('title', true).trim();
  const same = (a) => a.id === user.id && a.title.toLowerCase() === title.toLowerCase();
  const name = S.nameFor(user.id, i.options.getMember('player')?.displayName ?? user.username);

  if (i.options.getSubcommand() === 'remove') {
    if (!c.awards.some(same)) return S.say(i, `${name} does not have an award called ${title}.`);
    c.awards = c.awards.filter((a) => !same(a));
    S.saveCampaign(c);
    S.publishCampaign();
    return S.say(i, `${title} is taken back from ${name}.`);
  }
  const note = i.options.getString('note')?.trim() ?? '';
  c.awards = c.awards.filter((a) => !same(a));
  c.awards.push({ id: user.id, player: name, title, note });
  S.saveCampaign(c);
  S.publishCampaign();
  return S.say(i, `${title} goes to ${name}. It shows under Commendations in a minute.`);
}

async function handleFinale(i) {
  const winner = i.options.getString('winner', true);
  const c = S.loadCampaign();
  c.finaleWinner = winner === 'none' ? null : winner;
  S.saveCampaign(c);
  S.publishCampaign();
  return S.say(i, winner === 'none' ? 'The finale result is cleared.' : `The ${winner} are recorded as the finale winners.`);
}

module.exports = {
  commands: [phase, event, award, finale],
  handlers: { phase: handlePhase, event: handleEvent, award: handleAward, finale: handleFinale },
};
