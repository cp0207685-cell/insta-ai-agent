let ioInstance = null;

export function setIO(io) {
  ioInstance = io;
}

export function getIO() {
  return ioInstance;
}

export function emit(event, payload) {
  if (ioInstance) {
    ioInstance.emit(event, payload);
  }
}

export function emitToConversation(conversationId, event, payload) {
  if (ioInstance) {
    ioInstance.to(`conversation:${conversationId}`).emit(event, payload);
  }
}
