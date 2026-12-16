// One-time patch: connects the organiser commands to the bot.
const fs = require('node:fs');
function patch(file, marker, edits) {
  let s = fs.readFileSync(file, 'utf8');
  if (s.includes(marker)) { console.log(`${file} is already patched, skipping`); return; }
  for (const [from, to] of edits) {
    if (!s.includes(from)) { console.error(`FAILED: could not find in ${file}:\n${from}`); process.exit(1); }
    s = s.replace(from, to);
  }
  fs.writeFileSync(file, s);
  console.log(`patched ${file}`);
}
patch('index.js', 'organiser', [
  ["const { fixCommand, handleFix } = require('./extra');", "const { fixCommand, handleFix } = require('./extra');\nconst organiser = require('./organiser');"],
  ["fixCommand.toJSON()]", "fixCommand.toJSON(), ...organiser.commands]"],
  ["  queueArmies(publicList(loadAll()));\n});", "  queueArmies(publicList(loadAll()));\n  organiser.publishStatus();\n});"],
  ["  if (interaction.commandName === 'fixmatch')", "  if (await organiser.handle(interaction)) return;\n  if (interaction.commandName === 'fixmatch')"],
]);
patch('github.js', 'nameFor', [
  ["function toPublic(matches) {", "function toPublic(matches) {\n  const nm = (p) => require('./store').nameFor(p.id, p.name);"],
  ["players: [m.playerA.name, m.playerB.name],", "players: [nm(m.playerA), nm(m.playerB)],"],
  ["? m.playerA.name\n          : m.playerB.name,", "? nm(m.playerA)\n          : nm(m.playerB),"],
  ["module.exports = { queueSync,", "module.exports = { queueFile, queueSync,"],
]);
patch('armies.js', 'nameFor', [
  ["return Object.values(all).map(({ name, armyName, characters, listUrl, photo }) => ({\n    name,",
   "return Object.entries(all).map(([id, { name, armyName, characters, listUrl, photo }]) => ({\n    name: require('./store').nameFor(id, name),"],
]);
