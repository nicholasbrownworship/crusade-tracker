// Puts all the organiser commands together for index.js.
const S = require('./store');

const parts = [require('./roster_cmds'), require('./campaign_cmds'), require('./match_cmds'), require('./pairing_cmds')];
const commands = parts.flatMap((p) => p.commands.map((c) => c.toJSON()));
const handlers = Object.assign({}, ...parts.map((p) => p.handlers));

// Returns true when the interaction was one of ours.
async function handle(interaction) {
  const run = handlers[interaction.commandName];
  if (!run) return false;
  if (!S.organiserOnly(interaction)) return true;
  try {
    await run(interaction);
  } catch (err) {
    console.error(`/${interaction.commandName} failed:`, err);
    if (!interaction.replied && !interaction.deferred) {
      await S.say(interaction, 'Something went wrong. Check the bot log.').catch(() => {});
    }
  }
  return true;
}

const publishStatus = () => { S.publishRoster(); S.publishCampaign(); };

module.exports = { commands, handle, publishStatus };
