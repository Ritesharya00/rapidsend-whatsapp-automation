module.exports = function(io) {
  io.on('connection', (socket) => {
    console.log('Socket.io client connected:', socket.id);
    // All event emits will be handled in other modules
    socket.on('disconnect', () => {
      console.log('Socket.io client disconnected:', socket.id);
    });
  });
};
