/**
 * Reply Handler — delegates to conversation engine.
 */

const conversationEngine = require('./conversationEngine');

async function process(msg, receiverNumber, sessions, io) {
  await conversationEngine.process(msg, receiverNumber, sessions, io);
}

module.exports = { process };
